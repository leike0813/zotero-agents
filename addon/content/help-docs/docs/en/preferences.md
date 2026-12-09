# Preferences

Zotero Agents settings are located at **Zotero → Settings → Zotero Agents** (Windows/Linux) or **Zotero → Preferences → Zotero Agents** (macOS).

## Workflow Settings

### Workflow Directory

- **Path**: Custom directory for storing workflows
- **Default Location**: `<Zotero Data>/zotero-agents/data/workflows`
- **Scan Workflows**: Click the button to rescan the directory and load all workflows

### Skill Directory

- **Path**: Custom directory for storing skill packages
- **Scan**: Click the button to scan the directory and load skills

### Official Workflow Packages

Official workflows are distributed through separate Content Packages, decoupled from the plugin itself.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Workflow Settings Page" title="Workflow Settings Page" loading="lazy" /><figcaption>Workflow Settings Page</figcaption></figure>

| Setting | Type | Description |
|---------|------|-------------|
| **Install Official Workflow Packages** | button | Download and install the latest official package from GitHub / Gitee |
| **Check for Updates** | button | Check if a new version is available remotely |
| **Status** | text | Displays the currently installed package version and channel information |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="Official Workflow Package Contents" title="Official Workflow Package Contents" loading="lazy" /><figcaption>Official Workflow Package Contents</figcaption></figure>

#### Update Channels

You can choose from three update channels:

| Channel | Description |
|---------|-------------|
| **stable** | Stable release (recommended) |
| **beta** | Beta release, includes upcoming features |
| **dev** | Development release, includes the latest experimental changes |

After switching channels, click **Check for Updates** to get the latest package for that channel.

### Runtime Settings

- **Enable Skill Run Feedback**: When enabled, skill runs can write Markdown feedback sidecars, which are collected by the Dashboard Skill Feedback panel

## Host Bridge

An embedded HTTP service for external AI tools and CLI access to the Zotero library. See [Host Bridge](#doc/backends%2Fhost-bridge) for details.

| Setting | Type | Description |
|---------|------|-------------|
| **Enable MCP Server** | boolean | Also expose the MCP protocol interface |
| **Disable Write Approval** | boolean | Dangerous: bypass all write approvals |
| **Enable LAN Access** | boolean | Allow LAN access |
| **Fixed Port** | boolean | Use a fixed port instead of a random one |
| **Port Number** | number | Fixed port value (default 26570) |
| **LAN IP** | string | Manually specify the advertised IP (leave empty for auto-detection) |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Host Bridge Settings Page" title="Host Bridge Settings Page" loading="lazy" /><figcaption>Host Bridge Settings Page</figcaption></figure>

Action buttons:

- **Start/Show Endpoint**: Start the service and display the endpoint URL
- **Rotate Token**: Rotate the session token
- **Create/Rotate Master Token**: Generate a persistent token
- **Copy Master Token**: Copy to clipboard
- **Copy Remote CLI Profile**: Get the remote connection configuration
- **Install CLI**: One-click install `zotero-bridge`. On Linux and macOS, only user directories are selected automatically; if neither user directory is in `PATH`, the CLI is installed to `~/.local/bin` and the page shows shell-profile commands to enable the bare command.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Host Bridge Dangerous Actions Area Expanded" title="Host Bridge Dangerous Actions Area Expanded" loading="lazy" /><figcaption>Host Bridge Dangerous Actions Area Expanded</figcaption></figure>

## SkillRunner Local Backend

> ⚠️ This mode is only suitable for users who are completely unfamiliar with installing agent tools and cannot use Docker. If you already have an ACP agent or can use Docker, please prefer the [ACP backend](#doc/backends%2Facp) or [Docker-deployed Skill-Runner](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment).

The local Skill-Runner starts and stops with the plugin — closing Zotero terminates all tasks. Runtime management features:

| Feature | Description |
|---------|-------------|
| **One-click Deploy** | Download and install the latest version of the Skill-Runner runtime |
| **Start** | Start the local Skill-Runner process |
| **Stop** | Stop the running local Skill-Runner |
| **Uninstall** | Remove the installed runtime files |
| **Open Management UI** | Open the backend management interface in the plugin |
| **Open Skills Folder** | Open the directory where skill files are stored |
| **Refresh Model Cache** | Update the backend's model list cache |
| **Open Debug Console** | View backend log output |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="SkillRunner Local Backend Settings Page" title="SkillRunner Local Backend Settings Page" loading="lazy" /><figcaption>SkillRunner Local Backend Settings Page</figcaption></figure>

## Backend Manager

Manage all backend profiles:

- Grouped by provider (SkillRunner, ACP, Generic HTTP)
- Add/edit/delete backends
- Each backend can be configured with: ID, Base URL, Bearer Token, Timeout

## Vector Retrieval {#vector-retrieval}

Configure the embedding service used by Synthesis **Vector Search**. The Workbench and this Preferences section save through the same Host-owned settings path.

1. In **Connections**, add or select a connection and give it a descriptive name. Turn on **Enable vector retrieval**.
2. Choose **Protocol**: OpenAI-compatible, Ollama, TEI, Cohere, Voyage, or Gemini.
3. Enter the **Service URL** and exact **Model ID**. **Discover models** can identify catalog-advertised models; model discovery is optional, and its dimension hints do not establish the actual output dimension.
4. Choose authentication: none, **Bearer token**, or **Custom header** with a header name. The API key is stored encrypted.
5. Expand **Advanced options** when needed. Set **Vector dimensions** only for services that require an explicit output size. Configure **Query prefix**, **Document prefix**, and `common` / `query` / `document` JSON parameters for models that expect them.
6. Expand **Primary and fallback connections** to choose a primary connection and add fallbacks in order. Fallbacks are filtered by the effective encoding identity before routing.
7. Select **Item metadata**, **Attachment full text**, **Analysis content**, and **Include topic sections**. Clearing all three paper-source boxes while keeping Topic sections selected produces a Topic-only index.
8. Use **Save** to persist offline. This performs no network request and starts no indexing work. Use **Save and test** to save the draft and run the synthetic query/document probe.

A successful probe records the actual dimensions and the tested request/encoding configuration. A failed probe leaves the configuration saved but marked saved and unverified. Changes to the endpoint or credential invalidate the prior test. Changes to prefixes or other effective encoding options change the index identity and require a rebuild before the new encoding can be used.

The next steps run in **Synthesis Workbench → Vector Search**. Expand **Index details and maintenance** to **Build index**, **Update index**, or **Rebuild index**; then use **Semantic search** or inspect **Index contents**. The complete build, maintenance, and query sequence is documented under [Vector Search](#doc/synthesis%2Findex-and-citation#vector-search).

## WebDAV Sync

Cross-device durable synchronization for Synthesis Workbench. See [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) for details.

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| **Enable WebDAV Sync** | boolean | `false` | Main switch |
| **Base URL** | string | `""` | WebDAV server address |
| **Remote Path** | string | `"zotero-agents"` | Remote directory path |
| **Username** | string | `""` | WebDAV username |
| **Password/Token** | encrypted | `""` | Password or app token (AES-256-GCM encrypted) |
| **Auto Sync** | boolean | `false` | Automatically trigger sync after each change |
| **Auto Retry** | boolean | `false` | Automatically retry on failure |

Action buttons: Save Settings, Save Credential, Test Connection. Conflict choices are determined by the server's current `allowedActions`; see the conflict procedure on the [WebDAV Sync](#doc/synthesis%2Fwebdav-sync#conflict-handling) page.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="WebDAV Sync Settings Page" title="WebDAV Sync Settings Page" loading="lazy" /><figcaption>WebDAV Sync Settings Page</figcaption></figure>

## Runtime Data

Displays the persistence root directory, runtime usage, and integrity diagnostics:

- **Persistence Root**: `<Zotero Data>/zotero-agents/`
- **State and Data Trees**: reports root state, `data/`, `runtime/`, cache, logs, temp storage, and integrity problems
- **Directory Sizes**: Shows current usage for the persistence root and its diagnostic areas
- **Diagnostics Panel**: Detects filesystem and database issues such as retained WAL files or integrity failures

The state databases, including `<Zotero Data>/zotero-agents/state/synthesis.db`, and applied Topic `current` trees are diagnostic-only in this panel and cannot be cleaned up here.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="Runtime Data and Persistence Management Page" title="Runtime Data and Persistence Management Page" loading="lazy" /><figcaption>Runtime Data and Persistence Management Page</figcaption></figure>

## General Options

- **Default Backend**: Select the default backend instance to use
- **Auto-start Local Backend**: Automatically start Skill-Runner when Zotero starts
- **Log Level**: Set the logging level
- **Enable Built-in Markdown Reader**: When checked, double-clicking `.md` attachments opens them in the built-in reader; when unchecked, the system default opener is restored (enabled by default)

## Settings Navigation Path

```
Zotero → Settings → Zotero Agents
├── Workflow Settings
│   ├── Workflow Directory
│   ├── Skill Directory
│   ├── Official Workflow Packages
│   └── Runtime Settings
├── Host Bridge
│   ├── Service Start/Stop
│   ├── Network & Port
│   └── Token Management
├── SkillRunner Local Backend
├── Backend Manager
├── Vector Retrieval
├── WebDAV Sync
├── Runtime Data
└── General Options
```
