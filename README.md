<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <strong>English</strong> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Docs</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Repository history:** Zotero Agents was formerly named **Zotero Skills**. The old repository remains at https://github.com/leike0813/Zotero-Skills for historical releases and migration records.

---

<p align="center">
  <strong>Your Zotero library, powered by AI Agents.</strong><br/>
  <sub>Turn literature search, reading, curation, synthesis, and writing preparation into auditable, reusable research knowledge.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Quick_Start-4_steps-2ea44f?style=for-the-badge" alt="Quick Start" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Download-Latest_Release-0366d6?style=for-the-badge" alt="Download" />
  </a>
</p>

---

Zotero Agents brings AI Agents directly into Zotero as an end-to-end research workbench. Papers stop sitting as disconnected PDFs: each reading pass, citation match, tag decision, and topic review accumulates inside your library as structured, inspectable evidence.

You stay in charge of research judgment while Agents handle the heavy lifting. Run **Literature Analysis** to generate a structured digest, reference table, citation analysis, and paper score in one pass; use **Literature Search & Ingest** to discover, filter, and add candidate papers after your approval; normalize tags and repair bibliographic metadata against library rules; open **Deep Reading** for interactive HTML close-reading views; and run **Topic Planner** plus **Topic Synthesis** to map foundational work, competing methods, and open gaps into structured reports and presentation slides.

Four subsystems power the plugin:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Pluggable Workflows** | **Assistant Sidebar & Workspace** | **Synthesis Workbench** | **Host Bridge Ecosystem** |
| Decoupled workflow packages installed independently from the plugin shell, supporting Built-in Agent, ACP, Skill-Runner, HTTP, and local steps | Chat with Agents over live library context via Built-in Agent or ACP, monitor skill runs, switch grouped models, and approve write actions | Rust-backed native sidecar for citation graphs, canonical references, concepts, tags, topic reports/slides, and optional vector search | `zotero-bridge` CLI, MCP server, bundled Library Agent skills, and Hermes Librarian profile for external automation |

---

## Quick Navigation

| I want to... | Start here |
| --- | --- |
| Install and run my first workflow | → [4-Step Quick Start](#4-step-quick-start) |
| Process papers (digests, scores, translation, deep reading) | → [Core Workflows](#core-workflows) · [Complete Official Workflow Catalog](#complete-official-workflow-catalog) |
| Build citation graphs, concepts, vector search, and topic reviews | → [Synthesis Workbench](#synthesis-workbench) |
| Chat with Agents about my library inside Zotero | → [Assistant Workspace & Sidebar](#assistant-workspace--sidebar) |
| Connect external Agents (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP & External Agents](#host-bridge-mcp--external-agents) |
| Compare Agent engines and token costs | → [AI Engines & Costs](#ai-engines--costs) |
| Understand the architecture or contribute | → [Architecture Overview](#architecture-overview) · [Developer Docs](#developer-docs) |
| Read the full user manual (9 languages) | → [Documentation Site](https://leike0813.github.io/zotero-agents/) |

---

## Installation & System Requirements

### System Requirements

- [Zotero 7, 9, or 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Built-in Agent (recommended)**: Use a ChatGPT plan or model-service API key directly in Zotero; no local Agent CLI or separate backend service is required
- **ACP backend (optional)**: Any locally installed ACP-compatible Agent CLI, or Node.js/npm for `npx`-launched presets
- **Skill-Runner backend (optional)**: A running [Skill-Runner](https://github.com/leike0813/Skill-Runner) instance (Docker recommended)
- **MinerU PDF parsing (optional)**: A [MinerU](https://mineru.net) API token (or self-hosted compatible HTTP endpoint)

> **Zotero version support:** The production manifest targets Zotero 7 through 10. Automated real-host gates verify pinned representative releases — **7.0.32**, **9.0.6**, and **10.0.1** — on Windows x64 and Linux x64. macOS Intel and Apple Silicon run formal-XPI Zotero 10 smoke checks as non-blocking evidence. Representative-version gates verify those exact builds rather than every historical patch release.
>
> The development manifest also allows Zotero 11. Testing on 11.0.1 is pending. The published plugin and official workflows still require Zotero 10 or earlier.

### Backend Types

| Backend Type | Recommendation | Use Case | Setup |
| --- | --- | --- | --- |
| **Built-in Agent** | 🥇 First choice | Sign in with a ChatGPT plan or connect a model-service API key in Zotero; use it for chat and compatible workflows without installing a local CLI | Preferences → Zotero Agents → **Open Built-in Agent Settings** (or Backend Manager → Built-in Agent) |
| **ACP** | External option | Direct connection to local Agent CLIs via **38 built-in presets** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor, etc.), with optional `npx` managed cache and isolated environments | Backend Manager → ACP → **Add from Preset** |
| **Skill-Runner (Docker)** | Persistent external option | Persistent background service decoupled from Zotero's lifecycle; supports LAN sharing | Deploy via Docker Compose, then add Base URL in Backend Manager |
| **Skill-Runner (One-click Local)** | Local fallback | Starts and stops with Zotero; closing Zotero terminates running jobs | One-click Deploy in Preferences |

> Built-in Agent uses your ChatGPT plan or model-service API key, so provider usage rules apply. Two additional backend types require minimal or zero setup: **Generic HTTP** (used by HTTP API workflows such as **MinerU**, with a built-in `MinerU Official` preset) and **Pass-Through** (pure local operations such as note export/import, bundle transfer, and tag auditing).

---

## 4-Step Quick Start

### 1️⃣ Install the Plugin

Download the `.xpi` file from [Releases](https://github.com/leike0813/zotero-agents/releases) → Zotero `Tools` → `Add-ons` → ⚙️ → `Install Add-on From File…` → restart Zotero.

### 2️⃣ Install Official Workflow Packages

The plugin ships as an execution shell with no hardcoded business logic. Install the official content package right after setup:

- Right-click any item in Zotero → `Zotero Agents` → **Install Official Workflow Packages**
- Or install/update anytime from `Zotero → Settings → Zotero Agents`

Official packages are distributed independently across three release channels (`stable` / `beta` / `dev`), and the plugin checks for package updates automatically on startup.

### 3️⃣ Configure a Backend

**Option A — Built-in Agent (Recommended)**

Open `Zotero → Settings → Zotero Agents` → **Open Built-in Agent Settings** (or `Tools → Backend Manager → Built-in Agent`). Choose **Use a ChatGPT plan** and complete browser sign-in and plan confirmation, or choose **Use a model service API key**, select the service, and save its API key. Add a model if needed, choose the default model for conversations and Skill Runs, then close settings. No local Agent CLI installation is required.

**Option B — Connect an External ACP Agent**

Open `Tools` → `Backend Manager` → **ACP** tab → **Add from Preset** → pick your Agent (for example OpenCode, Codex, Claude Code, Gemini CLI, or Kilo Code) → toggle `Use npx` or `Isolated environment` if desired → **Save**.

**Option C — Configure MinerU for PDF → Markdown (Optional, Recommended)**

Register at [mineru.net](https://mineru.net) to get an API token → `Tools` → `Backend Manager` → **Generic HTTP** tab → **Add Generic HTTP Profile from Preset** → select `MinerU Official` → paste your token → **Save**.

**Option D — Docker Skill-Runner (For persistent background execution)**

Follow the [Docker Persistent Deployment guide](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment), then add the instance Base URL under the **SkillRunner** tab in Backend Manager.

### 4️⃣ Start Your First Conversation and Workflow

Open the sidebar from the toolbar or `Tools → Open Sidebar`, keep **Conversations** selected, and ask **Zotero Agent** about the current item or library. If no usable model is configured, choose **Configure** to open Built-in Agent settings.

Then right-click a paper (or its Markdown attachment) → `Zotero Agents` → **Literature Analysis**. Before submitting, check the backend and model in the workflow settings. When no backend was explicitly chosen, workflows that support Built-in Agent prefer it if a usable model is available; saved or explicitly selected external backends remain available. If no usable model is available, open settings from the workflow and return without losing your draft. When the run finishes, four structured notes appear under the item: **Digest**, **References**, **Citation Analysis**, and **Literature Score**.

> Full onboarding walkthrough: [Getting Started Guide](https://leike0813.github.io/zotero-agents/getting-started).

---

## Core Workflows

Everyday workflows triggered from the Zotero context menu or Dashboard:

| Workflow | What It Does | Trigger |
| --- | --- | --- |
| **Literature Analysis** ⭐ | Generates **Digest**, **References**, **Citation Analysis**, and **Literature Score** notes; can cascade into Tag Regulator | Right-click paper / `.md` → `Literature Analysis` |
| **Literature Explainer** | Multi-turn paper Q&A backed by source evidence, inline citations, and explicit uncertainty flags; saves study notes on request | Right-click paper → `Literature Explainer` |
| **Literature Deep Reading** | Produces a standalone interactive HTML close-reading document with section analysis, concepts, citations, and optional library enrichment | Right-click paper → `Deep Reading` |
| **Literature Translator** | Translates academic papers with glossary controls and quality gates while preserving structure | Right-click paper → `Literature Translator` |
| **Literature Metadata Curator** | Audits and repairs bibliographic metadata using identifiers and scholarly search evidence | Right-click item → `Literature Metadata Curator` |
| **Literature Search & Ingest** | Searches scholarly sources, filters candidates with your review, and ingests approved papers into Zotero | Dashboard → `Literature Search & Ingest` |
| **Tag Bootstrapper / Regulator / Auditor** | Builds a controlled tag vocabulary, infers/normalizes tags per item, and audits library-wide tag compliance | Dashboard / Right-click item |
| **Topic Planner & Topic Synthesis** | Incrementally plans library topics, runs the 3-step synthesis pipeline (Prepare → Core Enrichment → Finalize), and updates topics as papers change | Dashboard → `Topic Planner` / `Create` or `Update Topic Synthesis` |
| **Manuscript Literature Framing & Research Bundle** | Generates Introduction / Related Work LaTeX drafts or exports a portable research package of reports, sources, and evidence | Dashboard → `Manuscript Literature Framing` / `Export Research Bundle` |
| **MinerU PDF Parsing** | Converts PDF attachments into structured Markdown + extracted images | Right-click PDF → `MinerU` |
| **Note & Literature Bundle Transfer** | Exports/imports editable Markdown notes or moves complete parent items, attachments, notes, and payloads between Zotero instances via ZIP | Right-click items / Workflow menu |

> **About generated notes:** Literature Analysis notes are rendered from structured payloads stored alongside the item. Editing the note HTML directly does not update the underlying payload — use **Export Notes** → edit Markdown → **Import Notes** to keep both in sync.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Digest note" width="100%" /><br/><sub>Digest — Paper Abstract</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="References note" width="100%" /><br/><sub>References — Bibliography</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Citation analysis note" width="100%" /><br/><sub>Citation Analysis — Citation Insights</sub></td>
</tr>
</table>
</p>

---

## Recommended Research Flow

To go from raw PDFs to a structured review, run the steps in order:

### 1. Define Your Controlled Vocabulary

Start with **Tag Bootstrapper** so subsequent analysis runs map papers onto a consistent taxonomy:

```text
Dashboard → Tag Bootstrapper → Interactively define your domain tag vocabulary with the Agent
```

### 2. Ingest, Clean, and Analyze Papers

**Literature Analysis** builds the structured artifacts that feed every downstream synthesis feature:

```text
Add PDFs (or batch-discover via Literature Search & Ingest)
  → Right-click items → Literature Metadata Curator (optional metadata cleanup)
  → Right-click PDF → MinerU (PDF → Markdown for best extraction quality)
  → Right-click paper → Literature Analysis
     ├── Digest + References + Citation Analysis + Literature Score
     └── Tag Regulator runs automatically when enabled
```

### 3. Resolve Citations & Build the Citation Graph

Once a batch of papers has been analyzed:

```text
Synthesis Workbench → Index
  → Refresh Reference Sidecar & run Advance Matching (citation deduplication)
  → Open Review to approve or reject uncertain matches, then apply decisions
  → Open Graph to inspect the citation network, PageRank, and frontier scores
```

### 4. Plan and Synthesize Topics

Organize your analyzed corpus into topics and generate deep synthesis reports:

```text
Dashboard → Topic Planner (optional: cluster library into Planned Topics & Topic Graph relations)
  → Dashboard → Create Topic Synthesis (or Update Topic Synthesis when new papers arrive)
  → Agent runs Prepare → Core Enrichment → Finalize
  → Open Synthesis Workbench → Topics → Reader / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Topic Synthesis — Overview page" width="640" />
</p>

### 5. Draft or Package Research Outputs

```text
Select analyzed papers & Topics
  → Dashboard → Manuscript Literature Framing → Generate LaTeX Introduction & Related Work drafts
  → Or run Export Research Bundle → Export a self-contained bundle of reports, metadata, and source evidence
```

### More Scenarios

<details>
<summary><b>Ask deep questions about one paper — Literature Explainer</b></summary>

Right-click a paper → `Literature Explainer`. The sidebar opens an interactive session whose answers are grounded in source evidence with explicit uncertainty flags. Ask the Agent to save the session as a study note when you finish.

</details>

<details>
<summary><b>Free-form chat with live library context — ACP Chat</b></summary>

Select one or more items → open the sidebar **ACP Chat** tab → pick any configured ACP backend and model → ask questions across selected items or the broader library. Host Bridge supplies structured context automatically.

</details>

<details>
<summary><b>Semantic & hybrid search across papers and topics — Vector Search</b></summary>

Configure an embedding provider in `Settings → Zotero Agents` (6 protocols, 13 presets including OpenAI-compatible services and local Qwen3 models) → open `Synthesis Workbench → Vector Search` → build the vector index and search papers or Topic sections semantically.

</details>

<details>
<summary><b>Curate collections and audit tag compliance</b></summary>

Use **Collection Collector** to match library papers to a collection's semantic scope with human review, and run **Tag Auditor** anytime to inspect vocabulary compliance across your library without modifying metadata.

</details>

---

## Complete Official Workflow Catalog

<details>
<summary>Expand all 21 official workflows + Debug Probe</summary>

Workflows using the Skill-Runner contract can run on **Built-in Agent, ACP, or Skill-Runner backends** — pick the backend, model, and mode in workflow run settings before submitting. The Backend column below lists the external options for each workflow.

### Literature Processing

| Workflow | Backend | Description |
| --- | --- | --- |
| **Literature Analysis** ⭐ | `ACP / Skill-Runner` | Generates Digest, References, Citation Analysis, and Literature Score notes; optionally cascades into Tag Regulator |
| **Literature Explainer** | `ACP / Skill-Runner` | Stateful multi-turn Q&A with evidence verification and study-note generation |
| **Literature Deep Reading** | `ACP / Skill-Runner` | Produces a standalone interactive HTML close-reading document with concepts, citations, and optional library enrichment |
| **Literature Translator** | `ACP / Skill-Runner` | Translates academic literature with glossary management and structure preservation |
| **Literature Metadata Curator** | `ACP / Skill-Runner` | Audits and repairs bibliographic metadata using identifiers and scholarly search evidence |
| **Literature Search & Ingest** | `ACP / Skill-Runner` | Searches scholarly sources, reviews candidates, researches approved papers, and ingests them into Zotero |
| **MinerU** | `Generic HTTP` | Converts PDF attachments into structured Markdown and image artifacts |

### Synthesis & Writing

| Workflow | Backend | Description |
| --- | --- | --- |
| **Topic Planner** | `ACP / Skill-Runner` | Incrementally organizes library literature into Planned Topics and Topic Graph relations |
| **Create Topic Synthesis** | `ACP / Skill-Runner` | 3-step sequence (Prepare → Core Enrichment → Finalize) creating a structured Topic Synthesis |
| **Update Topic Synthesis** | `ACP / Skill-Runner` | Incrementally updates an existing Topic Synthesis from current scope and library changes |
| **Manuscript Literature Framing** | `ACP / Skill-Runner` | Interactively generates Introduction and Related Work LaTeX drafts from selected topics and evidence |
| **Export Research Bundle** | `ACP / Skill-Runner` | Assembles a portable research package of topic reports, metadata, core sources, and analysis payloads |

### Curation & Utilities

| Workflow | Backend | Description |
| --- | --- | --- |
| **Tag Bootstrapper** | `ACP / Skill-Runner` | Interactively creates a controlled tag vocabulary from library evidence |
| **Tag Regulator** | `ACP / Skill-Runner` | Normalizes existing tags against the controlled vocabulary and proposes new tags for review |
| **Tag Auditor** | `Pass-Through` | Audits library tags against the controlled vocabulary without modifying metadata |
| **Collection Collector** | `ACP / Skill-Runner` | Finds library papers matching a collection's meaning and adds approved matches to that collection |
| **Add Digest Representative Image** | `Pass-Through` | Picks an image from analyzed literature and attaches it as the digest's representative figure |
| **Note Export** | `Pass-Through` | Exports generated Zotero analysis notes to editable external Markdown files |
| **Note Import** | `Pass-Through` | Imports edited external analysis files and upserts their generated Zotero notes |
| **Literature Bundle Export** | `Pass-Through` | Exports selected parent items, collections, or libraries with child graphs and payloads into one portable ZIP |
| **Literature Bundle Import** | `Pass-Through` | Validates a literature bundle ZIP and reconciles its items, attachments, and notes into the target library |

### Diagnostics

| Workflow | Backend | Description |
| --- | --- | --- |
| **Debug Probe** | Multiple | Suite of diagnostic probes verifying sequence handoffs, apply contracts, interactive choices, Host Queue, and Host Bridge connectivity |

</details>

---

## Synthesis Workbench

Core workflows help you analyze individual papers; **Synthesis Workbench** organizes those outputs into a persistent, queryable knowledge layer.

Under the hood, Synthesis runs on a **native Rust sidecar** bundled directly in the universal XPI across seven platforms. Heavy operations — reference scans, graph rebuilds, vector indexing, and WebDAV sync — run outside Zotero's UI thread as durable **Public Maintenance Operations** with explicit progress, cancellation, retry, and recovery controls. After a restart, pending work waits for explicit continuation instead of replaying external side effects blindly.

The Workbench opens as a full Workspace Tab with **8 navigation surfaces** plus the **Topic Reader**:

| Surface | Function |
| --- | --- |
| **Home** | Library overview: insight cards, sync & maintenance status, review summary, and active topics |
| **Topics** | Topic management (create / update / browse / search) across graph, grid, and list views |
| **Concepts** | Four-layer concept knowledge base (concept / sense / alias / relation), overlayable on topic graphs and the reader |
| **Graph** | Citation graph visualization (force-directed / radial / component layouts) with topic filtering, centrality/frontier metrics, and standalone HTML export |
| **Index** | Canonical reference index: paper registry, citation bindings, global search, merge/deduplicate/redirect |
| **Vector Search** | Optional semantic & hybrid retrieval across papers and Topic sections, backed by configurable embedding connections (6 protocols, 13 presets including local Qwen3 models) |
| **Tags** | Controlled tag vocabulary management and AI tag proposal approval (Promote / Discard) |
| **Review** | Unified review queue for citation matches, concept proposals, and topic graph relations (accept / reject / batch apply) |

Opening any topic enters the **Topic Reader**, offering 8 structured sections (*Overview*, *Taxonomy*, *Claims*, *Compare*, *Future Directions*, *Coverage*, *References*, *Report*), a **Topic Slides** presentation mode, and **standalone HTML / Slides exports** for sharing outside Zotero.

The Workbench also includes **WebDAV durable bundle sync**, exchanging deterministic structured assets (tag vocabularies, topic syntheses, concept knowledge bases, approved bindings) across devices without replicating the live SQLite database.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Synthesis Workbench Home" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Citation Graph" width="100%" /></td>
</tr>
</table>

---

## Assistant Workspace & Sidebar

Collaborate with Agents without leaving Zotero through three unified interaction modes, featuring a **grouped searchable model picker with per-backend favorites**, **silent execution mode**, collapsible status headers, and structured write-permission approvals:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — Persistent conversation with live library context</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — End-to-end local Agent workflow runs with transcripts and approvals</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Monitor and interact with hosted Skill-Runner runs</sub></td>
</tr>
</table>

---

## Host Bridge, MCP & External Agents

When Zotero starts, the plugin hosts a local **Host Bridge** service so external Agents (Codex, OpenCode, Claude Code, Hermes, custom scripts, or automation runners) can read your library, query Synthesis indexes, and trigger workflows safely.

| Capability | Description |
| --- | --- |
| **Library & Full-Text Access** | Read items, notes, attachments, tags, collections, lexical search, and authorized full-text acquisition |
| **Workflow & Queue Control** | Discover, validate, trigger, and monitor Zotero workflows through the native Host Queue |
| **Synthesis Queries** | Query citation graphs, canonical references, concepts, topics, tags, and lexical/semantic evidence |
| **MCP Server** | Built-in MCP server mirroring **100 public capabilities** as structured tools for ACP and MCP clients |
| **Native CLI (`zotero-bridge`)** | **146 subcommands** shipped as prebuilt Rust binaries for 7 platforms (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Local Security** | Token authentication + Zotero-side write approval + scoped handles; your library stays local |

```mermaid
graph TD
    Agent([External Agents <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (Token + Approval)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero Host Process]
        HB --> API[Library & Queue API <br/> items / notes / attachments / workflows]
        HB --> Synth[Synthesis Native Sidecar <br/> graph / references / concepts / topics / search]
        HB --> MCP[MCP Server <br/> 100 mirrored public capabilities]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Three-Layer Agent-Facing Surfaces

Host Bridge publishes a layered skill architecture so external Agents can integrate at the exact level of autonomy you want:

| Layer | Surface | Role |
| --- | --- | --- |
| **Minimum** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | Native `zotero-bridge` CLI + offline machine-readable command contracts (`surface describe` / `surface search`) |
| **Generic** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Six task skills bundled inside the XPI (`library-agent` coordinator + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Hosted** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Resident Hermes profile with local cache/journal, watched-run monitoring, notifications, and scheduled maintenance |

---

## Pluggable Workflow Engine

The plugin itself is a **generic execution shell** — all domain workflows ship in external packages:

- **Decoupled Content Packages**: Install and update official workflows across `stable`, `beta`, and `dev` channels without waiting for a plugin release
- **Declarative Manifests & Hooks**: Define metadata, parameters, `validateSelection` rules, `preflight`, `buildRequest`, and `applyResult` hooks in `workflow.json` + lightweight JS modules
- **Sequence Orchestration**: Chain multiple skills with file handoff, workspace isolation, and recovery
- **Multi-Backend Routing**: Run the same Skill-Runner contract workflow on Built-in Agent, ACP, or Skill-Runner, alongside Generic HTTP and Pass-Through workflows
- **11-Language Localization**: Built-in UI and official workflow packages ship in `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT`, and `ru-RU`

> Custom workflow guide: [Custom Workflows Documentation](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Built-in Markdown Reader

**Double-click any `.md` attachment** in Zotero to read it directly inside Zotero without switching to an external editor.

| Feature | Description |
| --- | --- |
| **Outline Navigation** | Parses heading hierarchy (`h1`–`h4`) into a clickable left sidebar outline |
| **Full-Text Search** | Keyword search with highlighted matches |
| **Math Formulas** | KaTeX rendering for inline and block LaTeX equations |
| **Code Highlighting** | `highlight.js` syntax highlighting across mainstream languages |
| **Reading Controls** | Adjustable font size (`12px`–`24px`) and narrow (`860px`) / wide (`1160px`) width toggle |
| **Quick Actions** | Copy Markdown source or file path, or open in the system default app |
| **Auto Theme** | Follows Zotero's light and dark themes automatically |

Rendered via `markdown-it` with HTML sanitization. You can disable the built-in reader anytime in Preferences to revert to your OS default opener.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Built-in Markdown Reader" width="640" />
</p>

---

## AI Engines & Costs

Zotero Agents does not lock you into any model vendor. Use Built-in Agent with a ChatGPT plan or model-service API key directly in Zotero, or connect your own Agent subscription, Coding Plan, free tier, or API key through an external backend — **no middleman and no token markup**. Backend Manager includes **38 built-in ACP presets** covering major Coding Agents and CLIs.

### Worried about Token costs?

Every official skill is engineered with structured contracts and verification gates so **smaller or locally deployed models still produce reliable results**. You do not need the priciest frontier model for routine paper processing.

### Cost Reference

| Option | Cost | Description |
| --- | --- | --- |
| **Kilo Code Auto Free** | Free | Built-in Auto Free mode routes each request to an available free model with no API key required |
| **OpenCode Zen / OpenRouter Free** | Free | Built-in free models in OpenCode Zen or free-tier models via OpenRouter (rate-limited, zero cost) |
| **DeepSeek V4 Flash** | ~￥2 / paper | Pay-as-you-go; a full Literature Analysis run costs under ￥2 per paper |
| **Coding Plan** | Fixed monthly price | Usage-based Coding Plans (e.g., Bailian, Zhipu) invoked through Coding Agents make batch processing inexpensive |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | $10/month ($5 first month) | High-volume DeepSeek V4 Flash quota; subscribing via [this link](https://opencode.ai/go?ref=SZDFT9GZKW) grants $5 credit to both you and the author |

### Free Tier Limitations

| Limitation | What to Expect |
| --- | --- |
| **Rate Limiting** | Throttled to roughly 5–20 requests/minute depending on provider load; batch runs slow down accordingly |
| **Concurrency** | Usually limited to a single concurrent request; simultaneous workflows may queue or fail |
| **Model Availability** | Free pools can run out during peak hours (`model unavailable` / `capacity exceeded`) |
| **Model Rotation** | Providers may rotate backing models without notice, causing quality variation across runs |
| **No SLA** | Free endpoints offer no uptime guarantee |

> For reliable batch processing, a low-cost paid plan (OpenCode Go or a Coding Plan) usually pays for itself in saved time.

### Popular Engine Comparison

| Engine | Best For | Cost | Recommendation |
| --- | --- | --- | --- |
| **Codex** | Strong balance of speed and analytical quality, with thinking-stream display | Free tier (limited) / Paid | ⭐⭐⭐ First choice |
| **Kilo Code** | Built-in Auto Free mode and XDG-isolated configuration; also supports paid API keys | **Free** (Auto Free) / Paid | ⭐⭐⭐ Top free option |
| **OpenCode** | Strong literature performance with Qwen3.5-Plus / Kimi-K2.5 / GLM-5; supports Zen free tier, OpenRouter, and [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Free (Zen / OpenRouter) or low cost (Go) | ⭐⭐⭐ Strongly recommended |
| **Qwen Code** | Alibaba ecosystem users paired with Bailian Coding Plan | Depends on plan | ⭐⭐ Optional |
| **Gemini CLI** | Lightweight or exploratory tasks | Free tier available | ⭐ General |
| **Claude Code** | High instruction-following fidelity, slower/costlier for large batches | Paid | As needed |

> See [ACP Backend Configuration](https://leike0813.github.io/zotero-agents/backends/acp) for all 38 presets and [Skill-Runner Engine System](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) for hosted engine setup.

---

## Architecture Overview

<details>
<summary>Expand architecture diagram</summary>

```mermaid
flowchart TD
    Trigger([User / External Trigger: Menu · Dashboard · Sidebar · Host Bridge]) --> Context[Selection Context]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Workflow Engine]

    subgraph Metadata [Decoupled Content Packages]
        Manifest[workflow.json + hook scripts]
        Config[Backend Routing: Built-in Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Provider Registry] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Resolve Provider]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(Task Queue <br/> FIFO + Concurrency Control)]

    Queue --> RunType{Execution Type}
    RunType -->|Single| Single[Single Run]
    RunType -->|Sequence| Seq[Sequence Run]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero Host Handlers <br/> Notes · Tags · Attachments · Items]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis Sidecar <br/> SQLite · Citation Graph · Topics · Vector Index]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Design principle:** Zotero Library remains the source of truth for library facts; workflow packages declare domain logic; the plugin orchestrates execution and approvals; the bundled Rust sidecar owns Synthesis persistence and heavy computation.

</details>

---

## Current Scope & Notes

| Area | Current Status |
| --- | --- |
| **Zotero platform matrix** | Blocking real-host CI covers Zotero 7.0.32, 9.0.6, and 10.0.1 on Windows x64 and Linux x64; macOS Intel/Apple Silicon Zotero 10 runs formal-XPI smoke checks as non-blocking evidence |
| **Vector Retrieval (Optional)** | Embedding configuration (6 protocols, 13 presets), local vector index, and hybrid search are implemented and disabled until configured; live provider benchmarks and large-library cold-disk latency profiles are still being gathered |
| **WebDAV Sync** | Exchanges deterministic durable assets without copying live SQLite files; manual sync with periodic local backups of `<Zotero Data>/zotero-agents/` is recommended |
| **Large-scale Libraries** | Rust sidecar offload keeps UI responsive, while formal 10k+ item benchmark tuning remains ongoing |

> Found a bug or edge case? Please open an issue on [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Developer Docs

<details>
<summary>Expand local development guide & documentation index</summary>

### Prerequisites

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Rust toolchain** (required when building the Synthesis sidecar, `zotero-bridge` CLI, or Windows ACP WebSocket bridge locally)
- Local Zotero installation configured in `.env` (for live host development and Zotero E2E tests)

### Common Commands

```bash
npm install               # Install workspace dependencies
npm start                 # Dev serve with watch + auto-managed Mock Skill-Runner + Zotero launch
npm run start:direct      # Launch Zotero with built plugin directly (no watch/mock)
npm run harness:ui        # Read-only browser UI Harness (http://127.0.0.1:5177, no Zotero needed)
npm run lint:check        # Prettier + ESLint check
npm run test:node         # Sharded Node unit & contract tests (fast local loop)
npm run test:lite         # Real Zotero lite regression (core / ui / workflow)
npm run test:full         # Full Zotero regression + System E2E
npm test                  # Full routine gate (governance + native stage1 + Node + Rust + Zotero full/E2E)
npm run build             # Freshness checks + help docs + plugin/XPI build + typechecks
```

See `scriptComments` in [package.json](package.json) for the complete grouped command catalog (maintainer commands first, followed by agent/internal scripts).

### Documentation Index

| Document | Description |
| --- | --- |
| [Architecture Flow](docs/architecture-flow.md) | End-to-end execution pipeline overview |
| [Development Guide](docs/dev_guide.md) | Core modules, configuration model, and execution chain |
| [Workflow Components](docs/components/workflows.md) | Manifest schema, hooks, `validateSelection`, execution semantics |
| [Provider Components](docs/components/providers.md) | Provider contracts and request types |
| [ACP Backend Presets](docs/components/acp-backend-presets.md) | 38 ACP presets, managed `npx` cache, and isolation rules |
| [Host Bridge CLI Manual](docs/host-bridge-cli.md) | Connection, commands, handles, approvals, and protocol |
| [Host Bridge Agent Surfaces](docs/components/host-bridge-agent-surfaces.md) | Three-layer agent-facing architecture and governance |
| [Synthesis Layer](docs/synthesis-layer/README.md) | Rust native sidecar, domain model, citation graph, concepts, vector retrieval, WebDAV |
| [Testing Framework](docs/testing-framework.md) | Dual-runtime suites, Node shards, deep stress probes, CI gates |
| [Zotero E2E Guide](docs/dev/zotero-e2e.md) | Real-host E2E setup, stress tests, and native crash diagnostics |

</details>

---

## User Documentation

The complete user manual is hosted at [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (available in 9 languages).

It covers installation, official content packages, Built-in Agent / ACP / Skill-Runner / Generic HTTP backend setup, Backend Manager, every official workflow, Dashboard, Assistant Sidebar, Synthesis Workbench, Vector Search, WebDAV sync, Host Bridge / MCP / Hermes Librarian, Preferences, and custom workflow development.

---

## License

[AGPL-3.0-or-later](LICENSE)

## Acknowledgments

- Built on [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Uses [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Supported by the plugin ecosystem by [@windingwind](https://github.com/windingwind)
