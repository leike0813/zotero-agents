# Backend Manager

The Backend Manager is the unified dialog for managing backend profiles. Through it, you can add, edit, delete, and verify ACP, SkillRunner, and Generic HTTP connections. The built-in Zotero Agent is shown here as a read-only summary that launches its own settings window.

## How to Open

- **Menu**: **Tools → Backend Manager**

## Interface Layout

```
┌─────────────────────────────────────────────────┐
│  Backend Manager                        [Cancel] [Save] │
├─────────────────────────────────────────────────┤
│  [ACP] [SkillRunner] [Generic HTTP]              │
├─────────────────────────────────────────────────┤
│  ACP                                   [Add ACP] │
│                                                 │
│  ┌─ Display Name: [________]  ─┐               │
│  │  Command:      [________]    │               │
│  │  Arguments:    Arguments Editor │             │
│  │  Env Variables: Env Var Editor  │  [Remove]  │
│  └──────────────────────────────┘               │
│                                                 │
│  ┌─ Display Name: [________]  ─┐               │
│  │  ...                       │  [Remove]      │
│  └──────────────────────────────┘               │
└─────────────────────────────────────────────────┘
```

## General Operations

### Tab Switching

There are three tabs at the top of the dialog: **ACP**, **SkillRunner**, and **Generic HTTP**. Click a tab to switch to the corresponding backend type configuration area. Each tab lists all configured backends of that type.

### Adding a Backend

Click the **Add** button under a tab to create a new blank configuration row for that type. Fill in the fields and click **Save** in the bottom-right corner to apply.

### Editing a Backend

Modify fields directly in the configuration row. Unsaved changes will not take effect.

### Deleting a Backend

Click the **Remove** button within a configuration row to delete that backend. Deletions take effect after saving.

### Save & Cancel

| Button     | Location                                  | Function                                         |
| ---------- | ----------------------------------------- | ------------------------------------------------ |
| **Save**   | Bottom-right of the dialog                | Save all changes and close the dialog            |
| **Cancel** | Bottom-right of the dialog (next to Save) | Discard all unsaved changes and close the dialog |

If there are unsaved changes before closing the dialog, a confirmation prompt will appear.

---

## ACP Tab

ACP backends are locally running agent subprocesses. The configuration specifies the launch command, and the plugin manages the process lifecycle.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/backends/backend-manager_ACP.webp" alt="ACP Backend Configuration Page" title="ACP Backend Configuration Page" loading="lazy" /><figcaption>ACP Backend Configuration Page</figcaption></figure>

### Field Descriptions

| Field                     | Required | Description                                                                                                  |
| ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| **Display Name**          | Yes      | Display name for the backend, used to identify it in the Dashboard and sidebar                               |
| **Command**               | Yes      | Command to start the ACP backend (e.g., `opencode2 acp`)                                                     |
| **Arguments**             | No       | Additional arguments for the command, added one by one through the arguments editor                          |
| **Environment Variables** | No       | Additional environment variables, added one by one through the environment variable editor (key-value pairs) |

### ACP Presets

There is an **Add from Preset** dropdown at the top of the ACP tab. After selecting a preset, the plugin automatically fills in the command and common parameters.

Examples of preset default commands; see [ACP presets](#doc/backends%2Facp) for the complete preset catalog, installation requirements and isolation scope.

<!-- prettier-ignore -->
| Preset | Command |
| --- | --- |
| **OpenCode ACP** | `opencode2 acp` (optional npx: `npx -y --package @opencode/cli@2 opencode2 acp`) |
| **Codex** | `npx -y @agentclientprotocol/codex-acp@latest` |
| **Claude Code** | `npx -y @agentclientprotocol/claude-agent-acp@latest` |
| **Gemini CLI** | `gemini --acp` |
| **Hermes** | `hermes acp` |
| **Qwen Code** | `qwen --acp` |
| **GitHub Copilot** | `copilot --acp --stdio` |
| **Qoder CLI** | `qoder --acp` |
| **Cursor Agent ACP** | `cursor-agent-acp` |
| **DeepAgents** | `deepagents-acp` |
| **Auggie** | `auggie --acp` |
| **Kilo** | `kilo acp` |
| **Cline** | `cline --acp` |
| **CodeBuddy** | `codebuddy --acp` |
| **Grok** | `grok agent stdio` |
| **OpenCode ACP (Legacy)** | `opencode acp` (optional npx: `npx -y opencode-ai@1 acp`) |

You can still manually modify any field after selecting a preset.

### Action Buttons

| Button                      | Function                                                                      |
| --------------------------- | ----------------------------------------------------------------------------- |
| **Refresh Runtime Options** | Re-detect the backend's model list, mode list, and other runtime capabilities |

### Arguments Editor

**Add Argument**: Click the add button and enter the argument content.
**Remove Argument**: Click the remove button next to the argument.

### Environment Variable Editor

**Add Environment Variable**: Click the add button and fill in the Key and Value.
**Remove Environment Variable**: Click the remove button next to the variable.

---

## SkillRunner Tab

SkillRunner backends communicate with Skill-Runner services via HTTP API, supporting both local and remote deployment modes.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/backends/backend-manager_skillrunner.webp" alt="SkillRunner Backend Configuration Page" title="SkillRunner Backend Configuration Page" loading="lazy" /><figcaption>SkillRunner Backend Configuration Page</figcaption></figure>

### Field Descriptions

| Field              | Required | Description                                                                 |
| ------------------ | -------- | --------------------------------------------------------------------------- |
| **Display Name**   | Yes      | Display name for the backend                                                |
| **Base URL**       | Yes      | Address of the Skill-Runner service (e.g., `http://127.0.0.1:29813`)        |
| **Authentication** | No       | Select `none` (no authentication) or `bearer` (Bearer Token authentication) |
| **Auth Token**     | No       | Bearer Token (only fill in when authentication is set to bearer)            |
| **Timeout**        | No       | Request timeout (milliseconds)                                              |

### Action Buttons

| Button                  | Function                                                |
| ----------------------- | ------------------------------------------------------- |
| **Open Management UI**  | Open the Skill-Runner built-in Web management interface |
| **Refresh Model Cache** | Refresh the model list cache for this backend           |

---

## Generic HTTP Tab

Generic HTTP backends are used to send requests to any HTTP service, primarily for calling external APIs (such as the MinerU document parsing service).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/backends/backend-manager_generic-HTTP.webp" alt="Generic HTTP Backend Configuration Page" title="Generic HTTP Backend Configuration Page" loading="lazy" /><figcaption>Generic HTTP Backend Configuration Page</figcaption></figure>

### Field Descriptions

| Field              | Required | Description                                                      |
| ------------------ | -------- | ---------------------------------------------------------------- |
| **Display Name**   | Yes      | Display name for the backend                                     |
| **Base URL**       | Yes      | Base address of the HTTP service                                 |
| **Authentication** | No       | Select `none` or `bearer`                                        |
| **Auth Token**     | No       | Bearer Token (only fill in when authentication is set to bearer) |
| **Timeout**        | No       | Request timeout (milliseconds)                                   |

## Built-in Agent

The Built-in Agent tab shows a fixed summary: the backend name and its local target. It offers no editing controls, because connections, models, credentials, ChatGPT registrations, MCP tool sources, search sources, and maintenance all belong to the independent Zotero Agent settings window.

Click **Open Zotero Agent Settings** to launch it, or focus it if it is already open. Both windows can stay open at the same time, and opening the settings window never saves or discards your Backend Profile drafts. Reopening it keeps the drafts you were editing.

The settings window is also reachable without going through the Backend Manager:

- **Preferences**: **Settings → Zotero Skills → Backends → Open Zotero Agent Settings**, to the left of **Open Backend Manager**
- **Sidebar**: when a Pi conversation or Skill Run reports that no usable configuration exists, **Configure** opens the settings window directly

### Failure messages

Built-in Agent conversations, Skill Runs and their transcript rows share the same localized failure explanation. In normal mode, a failure shows the user-facing reason and a suggested next step. Technical identifiers such as the project failure code, HTTP status, provider error type, request ID and invocation ID appear only in details, copied diagnostics or the Dashboard **Built-in Agent** tab.

Model request failures, tool failures and Workflow writeback failures are reported independently. A tool call that fails and later recovers does not turn a successful result into a failure. When a Skill Run succeeds but Workflow writeback fails, the run keeps its successful execution outcome and shows the writeback failure separately.

Older history without structured failure evidence stays readable. It shows a compatible explanation from the saved failure code and safe HTTP status without guessing missing details. To inspect a current or historical failure, open the owner's details or the Dashboard **Built-in Agent** tab and use the matching failure record or diagnostic export.

## Backend Capability Detection

After saving a backend, the plugin automatically detects backend capabilities in the background:

- **ACP**: Checks command availability, connection initialization, model list, mode list, and computes a configuration fingerprint to detect subsequent changes
- **SkillRunner**: Checks API availability, engine list, model list
- **Generic HTTP**: Checks HTTP endpoint reachability

Detection results are displayed as backend status indicators in the Dashboard and sidebar.

## Next Steps

After configuration is complete, you can:

- Use the ACP backend in [ACP Chat](#doc/sidebar%2Facp-chat) or [ACP Skills](#doc/sidebar%2Facp-skills)
- Manage SkillRunner runs through the [SkillRunner Tab](#doc/sidebar%2Fskillrunner-tab)
- Use the configured backends to execute tasks in the [Workflow List](#doc/workflows%2Findex) and [Dashboard](#doc/dashboard)
