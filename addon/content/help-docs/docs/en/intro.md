# Zotero Agents

A Zotero plugin for executing agent skills.

<figure class="zs-doc-figure zs-doc-figure--poster"><img src="chrome://zotero-skills/content/help-docs/assets/img/poster.webp" alt="Zotero Agents research workbench poster" title="Zotero Agents research workbench poster" loading="lazy" /><figcaption>Zotero Agents research workbench poster</figcaption></figure>

## What is Zotero Agents?

Zotero Agents turns Zotero into a personal research workbench for the age of intelligent agents. It connects your literature library, agent backends, workflows, knowledge graphs, and external tools, transforming literature analysis from one-off Q&A into a sustainable, auditable, and extensible research process.

The first layer of capability is **pluggable workflows**. Researchers can break down complex literature tasks into reusable processes: paper parsing, deep reading, citation analysis, tag normalization, literature search, topic synthesis, review material generation, and more. Workflows can connect to different agent or service backends, leveraging agents' long-context understanding, tool calling, and multi-step reasoning to automate literature management and analysis workflows that would otherwise require repetitive manual operations, and to expand as research needs evolve.

The second layer is the **Assistant Sidebar**. It provides a coding-agent-style conversational interaction experience, supporting connections to various agent backends via the ACP protocol, as well as executing specific workflows through the Skill-Runner backend. You can ask agents to answer questions, analyze papers, search for related work, add references to your library based on the current item, selected literature, or the entire library, and continue conversations, confirmations, corrections, and progress tracking during long-running tasks.

In the **Synthesis Workbench**, you can review citation matches, explore the citation graph, and organize papers by topic. Topic Synthesis brings together the findings, methods, and disagreements in those papers so you can trace a claim to its source or identify a gap in your reading.

The fourth layer is the **Host Bridge**. Through the `zotero-bridge` CLI and MCP service, external agents can directly interact with the Zotero library: read literature context, search items, add new references, invoke analysis tasks, and write back structured results. With agent workflows like OpenClaw and Hermes, you can delegate literature search, filtering, analysis, summarization, and review drafting, allowing long-running research tasks to progress continuously in the background.

The core value of Zotero Agents is making the Zotero library a research environment where agents can genuinely work. Every reading, analysis, review, and writing preparation step can be accumulated as knowledge for the next phase of research.

> **Supported Zotero Versions**: The production manifest supports Zotero 7 through 10. Automated real-host gates use fixed representative releases—7.0.32, 9.0.6, and 10.0.1—on Windows x64 and Linux x64. Zotero 10 formal-XPI smoke also runs on macOS Intel and Apple Silicon as non-blocking evidence. This policy verifies those exact builds rather than every historical patch release.
>
> The development manifest also allows Zotero 11. Testing on 11.0.1 is pending. The published plugin and official workflows still require Zotero 10 or earlier.

:::tip Tip
The plugin ships with **no built-in business logic**. All workflows are provided through separate **official workflow packages** that users must download and install after installing the plugin. See the [Installation Guide](#doc/installation) for details.
:::

## Features

- **⚙️ Backend Management** — Supports ACP, Skill-Runner, and Generic HTTP backend types
- **🔧 Workflow System** — Define multi-step automated processing pipelines
- **📊 Dashboard** — Monitor task status, browse history, and inspect logs
- **🖥️ Sidebar Panel** — Interact with backends without leaving your current work context
- **📖 Built-in Markdown Reader** — Double-click `.md` attachments to open in Zotero, with outline, search, math rendering, and code highlighting
- **💬 ACP Chat** — AI conversation with literature as context
- **🔬 Synthesis Workbench** — Deep literature analysis platform
- **🏷️ Tags Management** — Controlled tag vocabulary and automatic tagging
- **📈 Citation Graph** — Citation relationship visualization and analysis
- **📝 Topic Synthesis** — Automated topic analysis and report generation

## Quick Links

- [Installation Guide](#doc/installation) — Install the plugin and its dependencies
- [Getting Started](#doc/getting-started) — Configure your first backend and run a skill
- [Backend Configuration](#doc/backends%2Findex) — Learn about the three supported backend types

## Documentation

| Section | Description |
|---------|-------------|
| [Installation Guide](#doc/installation) | Plugin installation, official workflow package installation, Skill-Runner backend deployment |
| [Built-in Markdown Reader](#doc/markdown-reader) | Double-click `.md` files to open in Zotero, with outline, search, and math rendering |
| [Backend Configuration](#doc/backends%2Findex) | Configuration guide for ACP, Skill-Runner, and Generic HTTP backends |
| [Workflow](#doc/workflows%2Findex) | Workflow introduction and invocation guide |
| [Dashboard](#doc/dashboard) | Central monitoring panel usage guide |
| [Sidebar & ACP Chat](#doc/sidebar%2Findex) | Sidebar panel and conversation features |
| [Synthesis Workbench](#doc/synthesis%2Findex) | Synthesis workbench usage guide |
| [Preferences](#doc/preferences) | Plugin settings reference |

## Project Resources

- [GitHub Repository](https://github.com/leike0813/zotero-agents)
- [Issue Tracker](https://github.com/leike0813/zotero-agents/issues)
- [Gitee Mirror](https://gitee.com/leike0813/zotero-agents)
