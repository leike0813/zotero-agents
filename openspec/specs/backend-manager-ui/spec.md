# Backend Manager UI

## Purpose

Provides the Zotero Backend Manager interface for Backend Profiles and the independent Built-in Agent Provider configuration page.

## Requirements

### Requirement: Backend Manager MUST expose SkillRunner management-page entry
系统 MUST 在 Backend Manager 的 SkillRunner profile 行提供“进入管理页面”动作，用于直接打开对应后端的管理 UI。  
对于插件托管本地后端 `local-skillrunner-backend`，Backend Manager SHALL 隐藏该行，避免用户误编辑；保存时 SHALL 保留该托管后端配置。

#### Scenario: local deploy auto-profile conflict is surfaced without overwrite
- **WHEN** Preferences local deploy flow attempts to auto-create `local-skillrunner-backend` profile but Backend Manager data already contains conflicting entry
- **THEN** system SHALL present a conflict warning for manual resolution
- **AND** system SHALL NOT overwrite the existing Backend Manager profile automatically

#### Scenario: managed local backend is hidden but preserved on save
- **WHEN** Backend Manager loads config containing `local-skillrunner-backend`
- **THEN** the UI SHALL NOT render an editable row for that backend
- **AND** saving changes to other rows SHALL keep the managed backend entry in persisted config

### Requirement: Backend Internal ID And Display Name Separation
Backend profiles SHALL use immutable internal IDs for runtime binding and editable display names for user-visible labels.

#### Scenario: Legacy profile migration
- **WHEN** backend config entries have `id` but no `displayName`
- **THEN** plugin SHALL set `displayName = old.id`
- **AND** plugin SHALL generate a new unique internal `id`

### Requirement: Managed Local Backend Isolation
Backend manager SHALL hide managed local backend entries using canonical managed ID only.

#### Scenario: Hide managed local backend
- **WHEN** backend manager renders backend rows
- **THEN** entries with ID `local-skillrunner-backend` SHALL NOT be shown in backend manager

### Requirement: Backend Manager SHALL offer common ACP backend presets

Backend Manager SHALL let users add common ACP backend profiles from
host-owned agent presets without manually entering command, args, env, or ACP
agent-family metadata.

#### Scenario: User previews and confirms an ACP backend preset

- **WHEN** the user clicks the ACP "add from preset" action
- **THEN** Backend Manager SHALL open a preset configuration subwindow
- **AND** the subwindow SHALL show agent presets on the left
- **AND** it SHALL show launch options and a read-only backend profile preview
  on the right.

#### Scenario: Preset launch options update the preview

- **WHEN** the user selects an agent preset
- **THEN** Codex, Claude Code, Factory Droid, Pi ACP, Amp ACP, and Command Code
  SHALL default `use npx` to enabled
- **AND** other agent presets SHALL default `use npx` to disabled
- **AND** `isolated environment` SHALL default to disabled for every preset.

#### Scenario: Kilo preset supports npx launch

- **WHEN** the user selects the Kilo ACP preset
- **THEN** Backend Manager SHALL allow the `use npx` option
- **AND** enabling `use npx` SHALL preview command `npx`
- **AND** the preview args SHALL include `-y`, `@kilocode/cli@latest`, and
  `acp`.

#### Scenario: Npx launch warning is visible

- **WHEN** the user enables `use npx`
- **THEN** the preview SHALL switch to the preset's npx command line
- **AND** the subwindow SHALL show a Node.js and npm prerequisite warning with
  a Node.js link.

#### Scenario: Isolation option is gated by agent support

- **WHEN** a preset does not support an isolated environment
- **THEN** Backend Manager SHALL disable the isolation option
- **AND** enabling isolation for a supported preset SHALL add the managed env
  variable to the preview
- **AND** the subwindow SHALL warn that the user must configure and authenticate
  the agent inside the displayed isolation path.

#### Scenario: Confirmed preset adds a normal editable ACP row

- **WHEN** the user confirms the preset subwindow
- **THEN** Backend Manager SHALL append a normal editable ACP row matching the
  read-only preview
- **AND** saving SHALL persist the row through the existing backend profile
  persistence path.

#### Scenario: Cancelled preset does not mutate draft rows

- **WHEN** the user cancels the preset subwindow
- **THEN** Backend Manager SHALL close the subwindow without adding a row.

#### Scenario: Preset backend already exists

- **GIVEN** the Backend Manager already contains a row with the preview backend
  id
- **WHEN** the user confirms the same preset options
- **THEN** Backend Manager SHALL NOT append a duplicate row
- **AND** it SHALL surface that the preset profile already exists.

#### Scenario: Manual ACP profile creation remains available

- **WHEN** the user clicks the generic add action for ACP profiles
- **THEN** Backend Manager SHALL append an empty editable ACP row
- **AND** existing manual command, args, env, and validation behavior SHALL be
  preserved.

#### Scenario: Expanded ACP catalog exposes confirmed launch entries

- **WHEN** the user opens the ACP preset selector
- **THEN** the 15 existing preset IDs SHALL remain available
- **AND** the selector SHALL also offer Cursor native ACP, Kimi Code, MiniMax
  Code, Mistral Vibe, OpenHands, DeepSeek Harness, Factory Droid, Goose, Junie,
  Kiro CLI, Pi ACP, Amp ACP, and Oh My Pi.

#### Scenario: Antigravity uses the installed Google CLI

- **WHEN** the user creates a Google Antigravity preset profile
- **THEN** the launch command SHALL be `agy` with the argument `acp`
- **AND** Backend Manager SHALL offer neither npm launch nor managed isolation for this preset
- **AND** the profile SHALL use the CLI's configured credentials and permissions.

#### Scenario: Additional catalog entries preview their supported launch modes

- **WHEN** the user selects one of the following ACP presets
- **THEN** Backend Manager SHALL offer the launch commands in this table, with Command Code using npm by default

| Preset ID | Installed command | Optional npm command |
| --- | --- | --- |
| `bob` | `bob acp` | `npx -y @ibm/bob@latest acp` |
| `devin` | `devin acp` | |
| `autohand` | `autohand --acp` | |
| `costrict` | `cs acp` | `npx -y @costrict/cs@latest acp` |
| `prime-agent` | `prime-agent --mode acp` | |
| `sourcecraft-code-assistant` | `src code -- acp` | |
| `trae-cli` | `traecli acp serve` | |
| `command-code` | `cmdc acp` | `npx -y --package command-code@latest cmdc acp` |

#### Scenario: Updated existing launch entries use current ACP arguments

- **WHEN** the user creates a Gemini, Qwen, or Qoder preset profile
- **THEN** the local commands SHALL be `gemini --acp`, `qwen --acp`, and
  `qoder --acp`, respectively
- **AND** Qwen SHALL NOT include the ignored `--experimental-skills` flag
- **AND** the existing preset IDs and npm package identities SHALL be preserved.

#### Scenario: MiniMax npx launch selects the ACP executable explicitly

- **WHEN** the user enables npx for MiniMax Code
- **THEN** the preview and confirmed backend SHALL use
  `npx -y --package @minimax-ai/code@latest mcode acp`
- **AND** managed npx caching SHALL identify `@minimax-ai/code@latest` as the
  package, rather than `mcode`.

#### Scenario: OpenHands isolation includes conversation storage

- **WHEN** the user enables isolation for OpenHands
- **THEN** `OPENHANDS_PERSISTENCE_DIR` SHALL point to the managed profile root
- **AND** `OPENHANDS_CONVERSATIONS_DIR` SHALL point to its `conversations`
  subdirectory
- **AND** the normal profile SHALL NOT inject either isolation variable.

#### Scenario: Preset updates preserve saved backend profiles

- **GIVEN** the user has saved a backend created from a previous preset
- **WHEN** the preset catalog is updated and Backend Manager loads that backend
- **THEN** its saved command, arguments, environment, and ID SHALL remain intact
- **AND** creating a new backend SHALL use the current preset metadata.

#### Scenario: Documented isolation and verification have bounded scope

- **WHEN** ACP preset documentation describes isolated profiles and support
- **THEN** it SHALL identify Amp ACP isolation as adapter state relocation
- **AND** it SHALL distinguish configuration-directory relocation from external
  caches, keyrings, credentials, or project configuration that remain shared
- **AND** new source-confirmed presets SHALL NOT be described as having passed
  real-agent connection tests without such evidence.

### Requirement: Backend manager MUST open SkillRunner management through Dashboard

Backend Manager MUST route SkillRunner profile management to the shared
Dashboard backend tab surface.

#### Scenario: open management from backend profile row

- **WHEN** 用户点击 SkillRunner profile 行的"进入管理页面"
- **THEN** 插件 MUST open or focus Task Dashboard
- **AND** Dashboard MUST select that backend tab's management subview
- **AND** Backend Manager MUST NOT open a standalone ztoolkit management dialog.

### Requirement: Backend Manager SHALL offer Generic HTTP backend presets

Backend Manager SHALL let users add common Generic HTTP backend profiles from
host-owned presets without manually entering endpoint, auth mode, token
placeholder, or default timeout metadata.

#### Scenario: User previews and confirms a Generic HTTP backend preset

- **WHEN** the user clicks the Generic HTTP "add from preset" action
- **THEN** Backend Manager SHALL open a preset selection subwindow
- **AND** the subwindow SHALL show Generic HTTP presets on the left
- **AND** it SHALL show a read-only backend profile preview on the right.

#### Scenario: MinerU Official preset metadata is shown

- **WHEN** the user selects the `MinerU Official` preset
- **THEN** the preview SHALL show profile id `mineru-official`
- **AND** the preview SHALL show display name `MinerU Official`
- **AND** the preview SHALL show base URL `https://mineru.net`
- **AND** the preview SHALL show bearer authentication
- **AND** the preview SHALL show timeout `600000`.

#### Scenario: Preset note link opens externally

- **WHEN** the selected Generic HTTP preset declares a localized note link
- **THEN** the subwindow SHALL show the localized note text
- **AND** clicking the note link SHALL ask the Zotero host to open the link
  externally.

#### Scenario: Confirmed preset adds a normal editable Generic HTTP row

- **WHEN** the user confirms the Generic HTTP preset subwindow
- **THEN** Backend Manager SHALL append a normal editable Generic HTTP row
  matching the preset
- **AND** the token input SHALL remain empty
- **AND** the token input SHALL show the preset token placeholder.

#### Scenario: Generic HTTP preset backend already exists

- **GIVEN** Backend Manager already contains a row with the preset backend id
- **WHEN** the user confirms the same Generic HTTP preset
- **THEN** Backend Manager SHALL NOT append a duplicate row
- **AND** it SHALL surface that the preset profile already exists.

#### Scenario: Manual Generic HTTP profile creation remains available

- **WHEN** the user clicks the generic add action for Generic HTTP profiles
- **THEN** Backend Manager SHALL append an empty editable Generic HTTP row
- **AND** existing auth token validation and persistence behavior SHALL be
  preserved.

### Requirement: Backend Manager SHALL expose independent Built-in Agent configuration

Backend Manager SHALL retain a read-only fixed-backend Zotero Agent status and an action opening or focusing its independent settings window, keeping the Built-in Agent tab limited to the single launcher button without extra controls or text. All detailed model, authentication, MCP, search and maintenance editing SHALL belong to that window. Settings actions SHALL persist independently of Backend Profile rows and SHALL leave ACP, SkillRunner and Generic HTTP actions unchanged.

#### Scenario: Save a Pi configuration
- **WHEN** the user saves or disables a Pi configuration in the independent settings window
- **THEN** Pi state is updated while existing Backend Profile configuration and drafts remain unchanged

#### Scenario: Open settings while Backend Profiles are unsaved
- **WHEN** the user opens Zotero Agent settings from Backend Manager
- **THEN** its independent window opens without saving or discarding Backend Profile drafts

#### Scenario: No usable configuration exists
- **WHEN** the catalog or saved selection is incomplete or unavailable
- **THEN** the summary displays its basic state and offers configuration rather than an execution action

### Requirement: Built-in Agent page manages ChatGPT registrations and plan use

The Zotero Agent configuration interface SHALL offer Continue with ChatGPT, distinct saved registration selection, reauthorization, cancellation, sign out/removal and explicit model refresh in its independent settings window rather than detailed Backend Manager forms. The interface SHALL expose only safe request-bound status, active registration and plan permission, welcome confirmation and Manage Usage. Active authorization SHALL retain its original request until completion or explicit cancellation.

#### Scenario: Plan permission missing
- **WHEN** a verified login lacks direct-plan scope
- **THEN** the page preserves login and offers explicit consent while blocking inference

#### Scenario: Login completes after window closes
- **WHEN** an authorization owner is closed
- **THEN** late result cannot replace another registration or publish into the closed window

### Requirement: Recovery and task consent preserve managed regions

Registration pause recovery SHALL be user-triggered and permit one trial; tasks SHALL separately expose explicit continuation and bounded task restart consent defaulting off in their existing task surfaces. Account/directory status in the configuration interface SHALL preserve drafts and unrelated region identity. Transcript-only changes SHALL not rebuild chrome or add transcript revisions to its signatures.

#### Scenario: Streaming while consent details are unchanged
- **WHEN** transcript chunks arrive with unchanged task consent and Details state
- **THEN** Details and all unrelated managed regions preserve DOM identity


### Requirement: OpenCode presets SHALL distinguish major versions

The catalog SHALL place `OpenCode ACP` first, defaulting to local `opencode2 acp` with optional `npx -y --package @opencode/cli@2 opencode2 acp`. The existing `opencode` preset SHALL be named `OpenCode ACP (Legacy)` and placed last, with npm constrained to `opencode-ai@1`. Saved profiles SHALL retain their values.

#### Scenario: New OpenCode profile
- **WHEN** the user opens the preset list
- **THEN** v2 SHALL be first and v1 SHALL be last with explicit legacy labeling.

#### Scenario: Version-specific isolation
- **WHEN** the user enables isolated OpenCode v2
- **THEN** configuration SHALL use its managed config directory and v2 question-denial permissions.

### Requirement: OpenCode preset names SHALL identify the preferred and legacy implementations

The modern preset SHALL be named `OpenCode ACP` and create profiles with base ID `acp-opencode2`, retaining npm and isolation suffixes. The legacy preset SHALL be named `OpenCode ACP (Legacy)`. Existing saved profile IDs, launch configurations and isolation directories SHALL remain unchanged.

#### Scenario: Create a modern npm preset

- **WHEN** the user creates the modern OpenCode preset using npm
- **THEN** its profile ID SHALL be `acp-opencode2-npx`
- **AND** existing OpenCode profiles SHALL retain their stored identities and configuration.

### Requirement: Backend Manager aligns with shared design tokens and viewport-safe selects

Backend Manager surfaces, provider tabs, buttons, status chips, warning notices, and preset modals SHALL use the shared `page-chrome.css` 5-tier design tokens in light and dark themes without hardcoded light-mode colors. Shared `CustomSelect` and `CustomMultiSelect` menus SHALL use viewport-clamped `position: fixed` positioning when layout geometry is present so dropdowns escape scrollable containers without overflowing the window.

#### Scenario: Backend Manager renders in dark theme
- **WHEN** Backend Manager is viewed in dark theme with ACP status chips and preset isolation warnings
- **THEN** chips and warnings render with theme-aware semantic tokens rather than hardcoded light colors

#### Scenario: CustomSelect opens near the edge of a scrollable profile list
- **WHEN** a user opens a `CustomSelect` menu near the bottom or edge of the Backend Manager body
- **THEN** the menu flips upward or clamps within viewport bounds while remaining inside its `.custom-select` container
