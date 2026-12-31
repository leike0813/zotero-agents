# Getting Started

## 1. Install Official Workflow Packages

The plugin itself contains no business logic. After installing the plugin, first install the official content package for workflows:

1. Right-click any Zotero item → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. Wait for the download and installation to complete
3. After successful installation, all official workflows will be visible in the Dashboard

You can also install or update the official packages at any time from **Zotero → Settings → Zotero Agents**.

Official content packages are distributed independently on the `stable` / `beta` / `dev` channels, and the plugin checks for updates at startup.

## 2. Configure a Backend

### Built-in Agent (Recommended)

No local Agent CLI or separate backend service is required. The Built-in Agent connects to model services directly inside Zotero, using either your ChatGPT plan or an API key.

1. Open **Zotero → Settings → Zotero Agents** and click **Open Built-in Agent Settings** (or **Tools → Backend Manager → Built-in Agent**)
2. On **Get started**, choose **Use a ChatGPT plan** and complete browser sign-in and plan confirmation, or choose **Use a model service API key**, select the service, and save the API key
3. Add a model if needed, choose the default model for conversations and Skill Runs, then close the settings window

ChatGPT plan usage and model-provider charges apply to conversations, workflows, and connection tests.

External backends remain available in Backend Manager:

### ACP Backend

Choose ACP if you already use a compatible agent. Check the preset’s installation and sign-in requirements before adding it in Backend Manager.

1. Open **Tools → [Backend Manager](#doc/backends%2Fbackend-manager)**
2. Switch to the **ACP** tab
3. Select your agent tool from the **Add from Preset** dropdown (Codex / OpenCode / Claude Code, etc.)
4. The preset auto-fills the command; click **Save** in the bottom-right corner

**First time using an agent tool?** Refer to the official documentation of the respective tool for installation:

| Agent | Installation Guide |
|-------|-------------------|
| **OpenCode** | [opencode.ai docs](https://opencode.ai/docs) |
| **Codex** | [OpenAI Codex docs](https://platform.openai.com/docs) |
| **Claude Code** | [Anthropic docs](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Google docs](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Alibaba Cloud docs](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ See [ACP Backend Configuration](#doc/backends%2Facp) for details

### MinerU Backend (for PDF Parsing)

The MinerU workflow can convert PDFs to Markdown, making it the ideal preprocessing step for all subsequent literature analysis. Configuration is straightforward:

1. Visit [mineru.net](https://mineru.net) to register an account, and obtain an API Token from **API → API Management**
2. Open **Tools → [Backend Manager](#doc/backends%2Fbackend-manager)**
3. Switch to the **Generic HTTP** tab, click **Add Generic HTTP Profile from Preset**, and choose `MinerU Official`
4. Enter your API token and keep the preset’s `bearer` authentication and `600000` ms timeout
5. Click **Save** in the bottom-right corner

→ See [MinerU Usage Guide](#doc/workflows%2Fmineru) for details

### Alternative: Docker-deployed Skill-Runner

If you need persistent background execution or LAN sharing, you can [deploy Skill-Runner with Docker](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment). After deployment, add a backend instance in the SkillRunner tab.

> For detailed operation instructions, see [Backend Manager](#doc/backends%2Fbackend-manager).

## 3. First Conversation and Workflow

### Start your first conversation

Open the sidebar from the toolbar or **Tools → Open Sidebar**. In **Conversations**, select **Zotero Agent**, choose a default model in the toolbar if needed, select an item, and ask about it. If no usable model is configured, click **Configure** to open Built-in Agent settings.

### Run your first workflow

Right-click a paper (or its `.md` attachment) → **Zotero Agents → Literature Analysis**. Before submitting, check the backend and model in the run settings. When no backend was explicitly chosen, workflows that support Built-in Agent prefer it if a usable model is available; saved or explicitly selected external backends remain available. If no usable model is available, open settings from the workflow and return without losing your draft. A complete run creates or updates four notes: **Digest**, **References**, **Citation Analysis**, and **Literature Score**.

## 4. Complete Workflow

Below is a complete end-to-end workflow. It is recommended to try each step in order. First, select a paper with a PDF attachment from your library.

### Step 1: PDF → Markdown (MinerU)

Right-click this paper (or directly right-click its PDF attachment), and select **Zotero Agents → MinerU**. After a short wait, a `.md` file of the paper content will be generated in the same directory as the PDF.

### Step 2: Try the Built-in Markdown Reader

Find the newly generated `.md` file in the Zotero attachment list and **double-click to open it in the built-in reader** — featuring outline navigation, search, math formula rendering, and code syntax highlighting. If you prefer not to use the built-in reader, you can disable it in Preferences and revert to the system default opener.

→ See [Built-in Markdown Reader](#doc/markdown-reader) for details

Before starting a workflow, confirm that the intended backend, model, and mode are selected in its run settings. For the first MinerU run, process one paper and open the generated Markdown attachment to verify the result before batch processing.

### Step 3: Run Literature Analysis

Right-click this paper (or directly right-click the `.md` attachment), and select **Zotero Agents → Literature Analysis**. A complete run generates four artifacts and creates or updates four notes under the item:

| Note | Content |
|------|---------|
| **Digest** | Paper digest — research background, methods, results, and conclusions |
| **References** | Structured references — a tabular citation list |
| **Citation Analysis** | Citation analysis report — citation context and citation intent classification |
| **Literature Score** | Paper score — total score, confidence, and rubric dimensions |

The workflow skips an item when all four valid results already exist. If only the score is missing or invalid, it regenerates the score and leaves the other notes unchanged. If any of the first three results is missing, it runs the full analysis.

→ See [Literature Analysis](#doc/workflows%2Fliterature-analysis) for details

### Step 4: Interactive Literature Explainer

If you have any questions about this paper, right-click and select **Zotero Agents → Literature Explainer**. The sidebar opens the chat panel, where you can converse with the agent about the paper's content. Answers are checked against source evidence, and citations and uncertainty flags let you inspect the basis and decide what to rely on. Ask for a study note if you want to keep one.

→ See [Literature Explainer](#doc/workflows%2Fliterature-explainer) for details

### Step 5: Deep Reading

When you need to thoroughly and systematically read an important paper, right-click and select **Zotero Agents → Deep Reading**. The agent will produce a polished standalone HTML document — including section analysis, key concepts, references, and bilingual translations. Enriched with your library information (if available), this document will also carry the broader research context, related concepts, and key questions.

→ See [Deep Reading](#doc/workflows%2Fliterature-deep-reading) for details

### Step 6: Topic Synthesis — From Individual Papers to the Big Picture

Once your library has reached a certain size and the relevant papers have all undergone literature analysis and tag normalization, you can create a Topic Synthesis.

In the Dashboard, run **Create Topic Synthesis** and describe the question you want to investigate. Open the report’s references to check which papers support each claim and where your library has gaps.

→ See [Topic Synthesis](#doc/workflows%2Ftopic-synthesis) for details

## Next Steps

- **Batch Processing**: Run [Literature Analysis](#doc/workflows%2Fliterature-analysis) on papers in your library in bulk to build the foundation for Synthesis
- **Tag System**: Use [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) to create a controlled vocabulary and standardize your metadata
- **Graph Exploration**: Visualize your citation network in the [Synthesis Workbench](#doc/synthesis%2Findex)
- **Custom Development**: Refer to [Custom Workflows](#doc/workflows%2Fcustom%2Findex) to create your own workflows
- **Report Issues**: Report problems on [GitHub](https://github.com/leike0813/zotero-agents/issues) or [Gitee](https://gitee.com/leike0813/zotero-agents/issues)
