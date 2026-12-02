# Dashboard

## Overview

The Dashboard is the central monitoring and control panel for Zotero Agents. Here you can view task status, manage workflows, browse history, and inspect runtime logs.

## How to Open

- **Toolbar Button**: Click the Zotero Agents icon in the Zotero toolbar
- **Menu**: **Tools → Open Dashboard**
- **Zotero Tab**: Opened via the menu, displayed as an independent Zotero tab

![Zotero Agents Toolbar Dashboard Button](/img/icon_workbench.png)

## Pages

### Home

The default page of the Dashboard, displaying:

- **Workflow List**: All available workflows, with run and settings buttons
- **ACP Chat Area**: Quick access to ACP conversations
- **ACP Skill Runs**: Skill run status for ACP backends
- **Skill Feedback**: View recent skill run feedback ratings and comments
- **Task Summary**: Overview of currently running tasks

![Dashboard Home](/img/docs/dashboard_home.png)

### Workflow Options

The workflow parameter settings page:

- View and modify configuration for each workflow
- Set default parameters
- Select the default backend

![Dashboard Workflow Options Page](/img/docs/dashboard_workflow-settings.png)

### Backends

The backend management page:

- List of all configured backends
- Task history for each backend
- Backend detail views (varies by type)

Backend detail views:

| Backend Type | Display |
|-------------|---------|
| Generic HTTP | Task table + runtime logs |
| SkillRunner | Run table + status area + conversation area + reply/cancel actions |
| ACP | Skill Run view |

![Dashboard ACP Backend Task List](/img/docs/dashboard_acp-backend.png)

![Dashboard SkillRunner Backend Task List](/img/docs/dashboard_skillrunner-backend.png)

### Products

Browsing and managing workflow products:

- View output artifacts from workflow runs
- Open product folders
- Preview and remove products

![Dashboard Product Storage](/img/docs/dashboard_products.png)

### Migrations

The Migrations page reviews legacy Literature References and Citation
artifacts in your personal library. On first startup and after a plugin or
migration-definition upgrade, Zotero Agents runs a read-only scan and shows
its progress. If it finds candidates, choose **Review migration** to inspect the
affected items or **Later** to return another time. The page remains
available from Dashboard → Migrations. Startup discovery never applies
migration decisions or writes to your library.

The migration wizard starts with an overview, then walks through each type of
problem. Each step explains the affected items, the available choices, and
their consequences. A group choice applies across all pages; searching narrows
the displayed items, but does not narrow that choice. Open an item's details
to choose an individual exception, or reset it to the group choice.

Items become included automatically when their problems are resolved. In the
final review, check the choices shown for each item and exclude any items you
want to leave for later. Confirm **Apply** to start writing the migration.
The results retain the original problems and applied choices. If a decision
fails or is stopped, your previous choices remain intact.

## Skill Feedback

The Skill Feedback panel displays recent skill run feedback:

| Column | Description |
|--------|-------------|
| Workflow | Name of the executed workflow |
| Backend | The backend that executed the run |
| Rating | User rating (1–5) |
| Comment | Feedback comment |
| Timestamp | When the feedback was submitted |

Actions:
- **Filter**: Filter by rating, workflow, or time range
- **Export**: Export feedback data for analysis

![Dashboard Skill Feedback Storage](/img/docs/dashboard_skill-feedback.png)

## Task Status

| Status | Description |
|--------|-------------|
| `queued` | Waiting to be executed |
| `running` | Currently executing |
| `waiting_user` | Waiting for user input |
| `waiting_auth` | Waiting for authorization |
| `succeeded` | Execution succeeded |
| `failed` | Execution failed |
| `canceled` | Canceled |

## Runtime Logs Viewer

The Dashboard includes a built-in log viewer:

- Filter by backend
- Filter by workflow
- Filter by log level
- Filter by time range
- Diagnostic export
- Issue summary copy

![Dashboard Runtime Logs Viewer](/img/docs/dashboard_logs.png)

## Toolbar Button

The Zotero Agents icon button in the Zotero toolbar supports:

- Left-click: Open/toggle the Dashboard
- Displays the count of running tasks
- Shows a popup with the list of running tasks
