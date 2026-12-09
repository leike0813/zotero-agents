# ACP Backend Presets

## Purpose

ACP backend presets are templates for creating local ACP backend profiles in Backend Manager. A preset defines its launch form, agent family, optional default environment variables, and optional isolated-environment rules. Selecting a preset creates an ordinary editable ACP profile; presets never rewrite existing saved profiles.

## Source Model

`src/modules/acp/chat/acpBackendPresets.ts` is the single source of truth:

```typescript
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
  agentFamily: NonNullable<BackendInstance["acp"]>["agentFamily"];
  isolation?: AcpBackendPresetIsolation;
};
```

`defaultEnv` is static configuration injected into every profile created from the preset. `isolation` describes path-based environment variables or command arguments that are added only when the user selects **Isolated environment**. The generated `BackendInstance.env` merges both sets without changing the preset's command or arguments.

OpenCode and Kilo define a static permission configuration:

| Preset                | Environment variable      | Value                                                                    |
| --------------------- | ------------------------- | ------------------------------------------------------------------------ |
| OpenCode ACP (Legacy) | `OPENCODE_CONFIG_CONTENT` | `{"permission":{"question":"deny"}}`                                     |
| OpenCode ACP          | `OPENCODE_CONFIG_CONTENT` | `{"permissions":[{"action":"question","resource":"*","effect":"deny"}]}` |
| Kilo                  | `KILO_CONFIG_CONTENT`     | `{"permission":{"question":"deny"}}`                                     |

## Preset Inventory

The local OpenCode v2 CLI 2.0.24 completed ACP initialization and returned 524
models; Oh My Pi 18.8.3 returned 804. Both accepted an advertised raw model
selection through ACP in temporary workspaces. MiniMax Code 0.6.3 required
authentication in its isolated data directory. These checks exercised catalog
and selection RPCs; they did not send prompts or verify a live Zotero popup.

| id                           | Bare command                            | Supports npx | Supports isolation                                         |
| ---------------------------- | --------------------------------------- | ------------ | ---------------------------------------------------------- |
| `opencode-v2`                | `opencode2 acp`                         | Yes          | `OPENCODE_CONFIG_DIR`                                      |
| `codex`                      | `codex-acp`                             | Yes          | `CODEX_HOME`                                               |
| `claude-code`                | `claude-agent-acp`                      | Yes          | `CLAUDE_CONFIG_DIR`                                        |
| `gemini-cli`                 | `gemini --acp`                          | Yes          | `GEMINI_CLI_HOME`                                          |
| `hermes`                     | `hermes acp`                            | No           | `HERMES_HOME`                                              |
| `qwen-code`                  | `qwen --acp`                            | Yes          | `QWEN_HOME`                                                |
| `github-copilot`             | `copilot --acp --stdio`                 | Yes          | `COPILOT_HOME`                                             |
| `qoder-cli`                  | `qoder --acp`                           | Yes          | `QODER_CONFIG_DIR`                                         |
| `cursor-agent-acp`           | `cursor-agent-acp`                      | Yes          | `--session-dir`                                            |
| `deepagents`                 | `deepagents-acp`                        | Yes          | No                                                         |
| `auggie`                     | `auggie --acp`                          | Yes          | No                                                         |
| `kilo`                       | `kilo acp`                              | Yes          | XDG config, data, and cache roots                          |
| `cline`                      | `cline --acp`                           | Yes          | `CLINE_DIR`                                                |
| `codebuddy`                  | `codebuddy --acp`                       | Yes          | `CODEBUDDY_CONFIG_DIR`                                     |
| `grok`                       | `grok agent stdio`                      | Yes          | `GROK_HOME`                                                |
| `cursor`                     | `agent acp`                             | No           | `CURSOR_CONFIG_DIR`                                        |
| `kimi-code`                  | `kimi acp`                              | Yes          | `KIMI_CODE_HOME`                                           |
| `minimax-code`               | `mcode acp`                             | Yes          | `MINIMAX_DATA_DIR`                                         |
| `mistral-vibe`               | `vibe-acp`                              | No           | `VIBE_HOME`                                                |
| `openhands`                  | `openhands acp`                         | No           | `OPENHANDS_PERSISTENCE_DIR`, `OPENHANDS_CONVERSATIONS_DIR` |
| `deepseek-harness`           | `dsh --profile acp`                     | Yes          | `DSH_HOME`                                                 |
| `factory-droid`              | `droid exec --output-format acp-daemon` | Yes          | No                                                         |
| `goose`                      | `goose acp`                             | No           | `GOOSE_PATH_ROOT`                                          |
| `junie`                      | `junie --acp=true`                      | No           | `JUNIE_HOME`                                               |
| `kiro-cli`                   | `kiro-cli acp`                          | No           | No                                                         |
| `pi-acp`                     | `pi-acp`                                | Yes          | `PI_CODING_AGENT_DIR`                                      |
| `amp-acp`                    | `amp-acp`                               | Yes          | `AMP_ACP_STATE_DIR`                                        |
| `oh-my-pi`                   | `omp acp`                               | No           | No                                                         |
| `antigravity`                | `agy acp`                               | No           | No                                                         |
| `bob`                        | `bob acp`                               | Yes          | No                                                         |
| `devin`                      | `devin acp`                             | No           | No                                                         |
| `autohand`                   | `autohand --acp`                        | No           | No                                                         |
| `costrict`                   | `cs acp`                                | Yes          | No                                                         |
| `prime-agent`                | `prime-agent --mode acp`                | No           | No                                                         |
| `sourcecraft-code-assistant` | `src code -- acp`                       | No           | No                                                         |
| `trae-cli`                   | `traecli acp serve`                     | No           | No                                                         |
| `command-code`               | `cmdc acp`                              | Yes          | No                                                         |
| `opencode`                   | `opencode acp`                          | Yes          | `OPENCODE_CONFIG_DIR`                                      |

OpenCode ACP is the first preset and defaults to the locally installed
`opencode2` command. Its npm option launches `npx -y --package
@opencode/cli@2 opencode2 acp`. Newly created profiles use the `acp-opencode2`
profile-id base; profiles saved before the rename keep their `acp-opencode-v2`
ids. The final `opencode` preset explicitly targets the v1 CLI and retains the
`opencode-ai@1` package for npm launches. Existing saved backend profiles keep
their configured commands and are not migrated.

When npx is selected, the profile command is `npx` and the preset's package and npx arguments are used. The profile id and display name receive the `(npm)` suffix. When isolation is selected for a supported preset, its profile id and display name receive the `(Isolated)` suffix.

`defaultUseNpx` is enabled for Codex, Claude Code, Factory Droid, Pi ACP, Amp ACP, and Command Code. Every other preset defaults to its installed CLI. Factory Droid also carries the ACP registry's `DROID_DISABLE_AUTO_UPDATE=true` and `FACTORY_DROID_AUTO_UPDATE_ENABLED=false` default environment. MiniMax Code ships several executables, so it omits `npxPackage` and expresses its npm launch through `npxArgs: ["--package", "@minimax-ai/code@latest", "mcode", "acp"]`, which the existing builders and npx cache parser already handle.

## Installation Prerequisites

Disabling npx launches the preset's named executable, which must already be installed (for example `gemini`, `copilot`, `opencode`, or `kimi`). Presets without an npx option always use the installed CLI: Hermes, native Cursor (`agent`), Mistral Vibe, OpenHands, Goose, Junie, Kiro CLI, and Oh My Pi. Pi ACP and Amp ACP are adapters that additionally require the underlying Pi and Amp CLIs. Oh My Pi is Bun-based. npx-default presets require Node.js and npm, and the package is materialized into the managed cache on first use. Native Cursor isolation is distinct from the `cursor-agent-acp` adapter's `--session-dir` rule.

## Bounded Isolation Scope

Project configuration and inherited credential environment variables remain available to the agent. These options relocate declared storage paths rather than creating an operating-system sandbox.

Isolation only relocates the declared filesystem roots. Amp ACP (`AMP_ACP_STATE_DIR`) relocates adapter thread and session state only; Amp configuration and credentials remain independently configured. Native Cursor (`CURSOR_CONFIG_DIR`) relocates the Cursor configuration directory. Copilot's own cache and Goose's keyring remain outside the injected paths. Kilo XDG isolation covers the observed core state paths but does not prove every subcommand or plugin avoids global directories. Oh My Pi is Bun-based, exposes no isolation option, and is offered only as an installed command.

## Managed npx Launch Cache

All ACP profiles ultimately enter the same adapter-to-transport launch boundary. A direct `npx` command, or an `npx` executable immediately after the `--` separator of an `uv` wrapper, uses a plugin-owned cache unless the backend profile environment explicitly defines `NPM_CONFIG_CACHE` (case-insensitive). Values inherited from the Zotero host process are defaults, not explicit backend configuration, and are replaced by the managed cache overlay.

The managed location is:

```text
<getRuntimePersistencePaths().cacheDir>/acp-npx/<opaque-cache-key>/generation-N
```

The opaque key is derived only from normalized backend id, npx executable identity, and package specification. It does not encode credentials, arbitrary arguments, environment values, or the complete command line. Launches with the same key hold a single-flight lease through ACP `initialize`, so concurrent first-use package materialization cannot modify the same generation simultaneously.

If a managed launch fails with the narrow npm `_npx` rename conflict class (`ENOTEMPTY` or `EEXIST` together with rename context), the adapter closes the failed physical attempt, atomically selects a fresh generation, and retries initialize once. The failed generation is not deleted on the launch path; its files remain ordinary plugin cache content governed by runtime cache cleanup. Authentication, protocol, model, network, and unrelated npm failures are never retried by this policy.

An `NPM_CONFIG_CACHE` or `npm_config_cache` value explicitly configured on the backend profile remains authoritative. The plugin does not override, rotate, clean, or delete that cache, and failures retain the transport stderr and exit diagnostics.

## Backend Manager Integration

Backend Manager serializes the current preset data, including `defaultEnv`, into the dashboard snapshot. The dashboard uses this data to display the same environment-variable preview that the host creates through `createAcpBackendFromPresetOptions()`. The host remains authoritative when the user confirms the preset and returns the editable profile row.

For isolated profiles, managed roots are under:

```text
<getRuntimePersistencePaths().dataDir>/acp-backend-environments/<backendId>
```

The plugin creates only managed path values that still match the corresponding isolation rule. Static inline configuration values are never treated as directories.

## Sources

The survey covers all 50 entries in the 2026-11-25 agent-harness-wiki catalog snapshot `web-v1-d2b784d62c98a19ea94565691970cbe86155748f`. The Wiki identifies harnesses and product surfaces. Upstream documentation, released packages, and the ACP Registry establish the available launch methods. The project has 38 presets, including the nine additions below.

| Preset                     | 2026-11-25 harness catalog evidence  | Project status                                                 | Evidence and limits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------- | ------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Antigravity CLI            | Listed as Antigravity                | ACP v1 handshake tested on Windows with CLI 1.5.18             | Google added `agy acp` in CLI 1.5.0. The default and isolated profiles returned four authentication methods (`oauth-personal`, `oauth-business`, `gemini-api-key`, and `agent-platform`) plus load, resume, list, and close. With `--process-per-session` the agent also advertised HTTP MCP. Both profiles returned `-32000` at session creation. The Registry's independent Google binary was at version 1.5.2. [CLI ACP guide](https://antigravity.google/docs/cli/acp) · [Registry](https://github.com/agentclientprotocol/registry/blob/main/antigravity-acp/agent.json) |
| IBM Bob                    | Listed as Bob Shell                  | **Upstream-supported; project preview-tested only**            | Registry currently declares pinned package `@ibm/bob@2.1.0` with `acp`; project follows the requested floating `@latest` optional npx form. No local ACP lifecycle test. [Registry entry](https://github.com/agentclientprotocol/registry/blob/main/bob/agent.json).                                                                                                                                                                                                                                                                                                          |
| Devin                      | Listed as Devin                      | **Upstream-supported; project preview-tested only**            | Registry binary distribution declares `devin acp`; no project lifecycle test. [Registry entry](https://github.com/agentclientprotocol/registry/blob/main/devin/agent.json), [Devin CLI docs](https://docs.devin.ai/cli).                                                                                                                                                                                                                                                                                                                                                      |
| Autohand                   | Listed as Autohand                   | **Upstream-supported; project preview-tested only**            | Registry describes native ACP and declares `--acp`; no project lifecycle test. [ACP guide](https://github.com/autohandai/code-cli/blob/main/docs/guides/ACP.md), [Registry entry](https://github.com/agentclientprotocol/registry/blob/main/autohand/agent.json).                                                                                                                                                                                                                                                                                                             |
| CoStrict                   | Listed as CoStrict                   | **First-party supported; project preview-tested only**         | Official docs specify `cs acp` over stdio and npm installation as `@costrict/cs`; npm `@3.0.35` exposes bin `cs`. Project uses requested `@latest`. [ACP docs](https://docs.costrict.ai/en/cli/config/acp), [installation](https://docs.costrict.ai/en/cli/guide/installation/), [npm package](https://www.npmjs.com/package/@costrict/cs).                                                                                                                                                                                                                                   |
| Prime Agent                | Listed as Prime Agent                | **First-party command confirmed; project preview-tested only** | Release v0.10.5 changelog explicitly mentions `--mode acp`; no project lifecycle test. [Changelog](https://github.com/PrimeIntellect-ai/prime-agent/blob/main/CHANGELOG.md).                                                                                                                                                                                                                                                                                                                                                                                                  |
| SourceCraft Code Assistant | Listed as SourceCraft Code Assistant | **First-party supported; project preview-tested only**         | Zed integration documents `src code -- acp` and requires OpenCode to be installed. No project lifecycle test. [SourceCraft Zed integration](https://vibe.sourcecraft.dev/portal/docs/en/sourcecraft/operations/zed).                                                                                                                                                                                                                                                                                                                                                          |
| TRAE CLI (China)           | Listed as Trae                       | **First-party supported; project preview-tested only**         | Official China CLI docs specify `traecli acp serve` and CLI 2.0 installation/login. [ACP docs](https://docs.trae.cn/cli_agent-client-protocol), [quick start](https://docs.trae.cn/cli_get-started-with-trae-cli-2).                                                                                                                                                                                                                                                                                                                                                          |
| Command Code               | Listed as Command Code               | Native ACP, preset preview tested                              | The published package exposes `cmd` and `cmdc` for the same executable. The preset uses `cmdc` so Windows resolves the agent correctly. [ACP docs](https://commandcode.ai/docs/acp) · [Windows docs](https://commandcode.ai/docs/windows) · [npm package](https://www.npmjs.com/package/command-code)                                                                                                                                                                                                                                                                         |

The stable [ACP Registry](https://github.com/agentclientprotocol/registry) is curated around agents whose authentication handshake is validated by registry CI. Its preview registry is a separate channel and preview distributions are not verified. Registry inclusion and schema compatibility are useful upstream evidence, but do not establish behavior with this client's prompts, permissions, session restoration, or user interface.

The 50 catalog records and their individual wiki membership and project ACP status are:

| Wiki harness               | Catalog status | Project ACP status                                                                                                                                         |
| -------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex                      | Listed         | First-party ACP adapter preset. [Adapter](https://github.com/agentclientprotocol/codex-acp)                                                                |
| Antigravity                | Listed         | Initialize tested; session creation blocked, see above                                                                                                     |
| Claude Code                | Listed         | ACP adapter preset maintained by Anthropic, Zed and JetBrains. [Registry](https://github.com/agentclientprotocol/registry/blob/main/claude-acp/agent.json) |
| OpenCode                   | Listed         | Presets; local runtime evidence recorded above                                                                                                             |
| Pi                         | Listed         | Third-party Pi ACP adapter preset. [Adapter](https://github.com/svkozak/pi-acp)                                                                            |
| Oh My Pi                   | Listed         | Preset; local runtime evidence recorded above                                                                                                              |
| Gemini CLI                 | Listed         | Preset; tested independently                                                                                                                               |
| Cursor                     | Listed         | Native Cursor ACP preset                                                                                                                                   |
| Cline                      | Listed         | ACP preset                                                                                                                                                 |
| Zoo Code                   | Listed         | No project ACP preset                                                                                                                                      |
| Kilo Code                  | Listed         | ACP preset                                                                                                                                                 |
| Kiro                       | Listed         | Kiro CLI preset                                                                                                                                            |
| Aider                      | Listed         | Third-party adapter available. [Adapter](https://github.com/jorgejhms/aider-acp)                                                                           |
| Goose                      | Listed         | ACP preset                                                                                                                                                 |
| Amp                        | Listed         | Third-party Amp ACP adapter preset. [Adapter](https://github.com/tao12345666333/amp-acp)                                                                   |
| Auggie                     | Listed         | ACP preset                                                                                                                                                 |
| Continue                   | Listed         | No released ACP server command verified. [CLI source and docs](https://github.com/continuedev/continue/blob/main/docs/cli/quickstart.mdx)                  |
| Qwen Code                  | Listed         | ACP preset                                                                                                                                                 |
| Trae                       | Listed         | China CLI ACP preset; see detailed evidence above                                                                                                          |
| Zed                        | Listed         | ACP client for external agents. [Zed documentation](https://zed.dev/docs/ai/external-agents)                                                               |
| Amazon Q Developer         | Listed         | No project ACP preset                                                                                                                                      |
| Command Code               | Listed         | First-party ACP docs; project preview tested                                                                                                               |
| CodeBuddy                  | Listed         | ACP preset                                                                                                                                                 |
| Junie                      | Listed         | ACP preset                                                                                                                                                 |
| Kimi Code                  | Listed         | ACP preset                                                                                                                                                 |
| MiniMax Code               | Listed         | ACP preset; local initialization evidence recorded above                                                                                                   |
| Mistral Vibe               | Listed         | ACP preset                                                                                                                                                 |
| Qoder                      | Listed         | ACP preset                                                                                                                                                 |
| GitHub Copilot             | Listed         | ACP preset                                                                                                                                                 |
| Devin                      | Listed         | Registry-supported; project preview tested                                                                                                                 |
| Crush                      | Listed         | Server and client support proposed upstream. [PR #4424](https://github.com/charmbracelet/crush/pull/4424)                                                  |
| Droid                      | Listed         | Factory Droid ACP preset                                                                                                                                   |
| Antinomy / Forgecode       | Listed         | ACP server is tracked as a missing feature. [Feature comparison](https://github.com/tailcallhq/forgecode/issues/3503)                                      |
| CoStrict                   | Listed         | First-party ACP docs; project preview tested                                                                                                               |
| Bob Shell                  | Listed         | Registry-supported; project preview tested                                                                                                                 |
| Lingma                     | Listed         | No project ACP preset                                                                                                                                      |
| Autohand                   | Listed         | Registry-supported; project preview tested                                                                                                                 |
| Codebuff                   | Listed         | Freebuff ACP server in an open upstream PR. [PR #1611](https://github.com/CodebuffAI/freebuff/pull/1611)                                                   |
| Grok Build                 | Listed         | ACP preset                                                                                                                                                 |
| Prime Agent                | Listed         | First-party changelog confirms ACP mode; project preview tested                                                                                            |
| Rovo Dev                   | Listed         | ACP tracked as an upstream feature request. [ROVODEV-27](https://jira.atlassian.com/browse/ROVODEV-27)                                                     |
| OpenHands                  | Listed         | ACP preset                                                                                                                                                 |
| Warp                       | Listed         | No released ACP server command verified. [Oz CLI reference](https://docs.warp.dev/agents/cli/oz-cli/)                                                      |
| Replit Agent               | Listed         | No project ACP preset                                                                                                                                      |
| Lovable                    | Listed         | No project ACP preset                                                                                                                                      |
| Bolt                       | Listed         | No project ACP preset                                                                                                                                      |
| Roo Code                   | Listed         | No project ACP preset                                                                                                                                      |
| SourceCraft Code Assistant | Listed         | First-party integration docs; project preview tested                                                                                                       |
| DeepSeek Harness           | Listed         | ACP preset                                                                                                                                                 |
| Deep Agents                | Listed         | DeepAgents ACP adapter preset                                                                                                                              |

The UI tests exercise all nine additions through the existing Backend Manager preview and confirm actions, including preservation of an unrelated saved profile. This validates project composition and profile creation, not process startup or ACP interoperability. Apart from Antigravity's initialize-only probe above, these additions have not been launched by this project.

The latest schema release checked on 2026-11-29 is v1.35.0, published on November 23. The v1 handshake uses `protocolVersion: 1`. Stable v1 also defines structured elicitation, terminal authentication, boolean configuration, and subagent sessions. Zotero Agents advertises form elicitation on connections that can collect a user response. The November release tightened the schema for boolean setters. [Schema release](https://github.com/agentclientprotocol/agent-client-protocol/releases/tag/schema-v1.35.0) · [ACP v1](https://agentclientprotocol.com/protocol/v1/overview)

ACP v2 is in Preview. Its draft changes how prompt submission and completion are reported and expands the state available to clients. The current client uses the v1 session lifecycle. [ACP v2 migration](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v2/migration.mdx)

First-party or ACP Registry command evidence for earlier entries remains linked below. Agent Harness Wiki coverage status and catalog membership are not treated as protocol conformance results.

| Agent                                                      | Primary source                                                                                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gemini CLI                                                 | https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/acp-mode.md                                                                                                                                         |
| Qwen Code                                                  | https://github.com/QwenLM/qwen-code/blob/main/packages/cli/src/config/config.ts (deprecated `--experimental-skills`) and https://github.com/QwenLM/qwen-code/blob/main/docs/users/configuration/settings.md (home) |
| Qoder CLI                                                  | https://docs.qoder.com/cli/acp and https://docs.qoder.com/cli/installation.md                                                                                                                                      |
| GitHub Copilot                                             | https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server and https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference.md                                   |
| Cline                                                      | https://docs.cline.bot/usage/acp and https://github.com/cline/cline/blob/main/sdk/packages/shared/src/storage/paths.ts                                                                                             |
| CodeBuddy                                                  | https://cnb.cool/codebuddy/codebuddy-code                                                                                                                                                                          |
| Cursor native ACP                                          | https://cursor.com/docs/cli/acp.md and https://cursor.com/docs/cli/reference/configuration.md                                                                                                                      |
| Cursor Agent ACP adapter (`@blowmage/cursor-agent-acp`)    | https://github.com/blowmage/cursor-agent-acp-npm                                                                                                                                                                   |
| Kimi Code Node CLI (`@moonshot-ai/kimi-code`)              | https://github.com/MoonshotAI/kimi-code                                                                                                                                                                            |
| MiniMax Code (`@minimax-ai/code`, multi-binary)            | https://github.com/MiniMax-AI/MiniMax-Code                                                                                                                                                                         |
| Mistral Vibe                                               | https://github.com/mistralai/mistral-vibe                                                                                                                                                                          |
| OpenHands CLI                                              | https://github.com/OpenHands/OpenHands-CLI                                                                                                                                                                         |
| DeepSeek Harness (`@deepseek-ai/dsh`, `dsh --profile acp`) | https://github.com/deepseek-ai/deepseek-harness/blob/da00f7f5358f2949383b35c14f548bc20187d80c/apps/cli/README.md                                                                                                   |
| Factory Droid command and env                              | https://github.com/agentclientprotocol/registry/blob/main/factory-droid/agent.json                                                                                                                                 |
| Goose                                                      | https://github.com/block/goose                                                                                                                                                                                     |
| Junie                                                      | https://github.com/agentclientprotocol/registry/blob/main/junie/agent.json and https://junie.jetbrains.com/docs/environment-variables.html                                                                         |
| Kiro CLI                                                   | https://kiro.dev/docs/cli/acp.md                                                                                                                                                                                   |
| Pi ACP adapter (`pi-acp`)                                  | https://github.com/svkozak/pi-acp                                                                                                                                                                                  |
| Pi coding agent (`PI_CODING_AGENT_DIR`)                    | https://github.com/earendil-works/pi/blob/83692682f095528f8b71652ddacff7075e36e893/packages/coding-agent/docs/configuration.md                                                                                     |
| Amp ACP adapter (`amp-acp`)                                | https://github.com/tao12345666333/amp-acp                                                                                                                                                                          |
| Amp                                                        | https://ampcode.com/manual                                                                                                                                                                                         |
| Grok Build (`grok agent stdio`, `GROK_HOME`)               | https://github.com/xai-org/grok-build                                                                                                                                                                              |
| Oh My Pi                                                   | https://github.com/can1357/oh-my-pi                                                                                                                                                                                |
| OpenCode v2 CLI and permissions                            | https://opencode.ai/v2/docs/cli/acp/ and https://opencode.ai/v2/docs/permissions/                                                                                                                                  |
