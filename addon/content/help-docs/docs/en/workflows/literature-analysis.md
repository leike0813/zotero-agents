# Literature Analysis

## Purpose

Generate literature digests, reference lists, citation analysis reports, and paper scores from PDF or Markdown attachments.

**Literature Analysis is the cornerstone of Agentic literature management** — every ingested paper should be run through this workflow. It establishes a structured knowledge foundation for each paper, and all advanced features such as citation graphs and Topic Synthesis depend on the outputs of this workflow.

This workflow runs the `literature-analysis` skill through a configured Skill-Runner or ACP backend to perform structured analysis of academic papers.

:::tip Best Practices
- **Extract Markdown first**: Before running Literature Analysis, it is recommended to use [MinerU](#doc/workflows%2Fmineru) to convert PDF to Markdown first. The original Markdown significantly improves AI understanding of paper structure.
- **Initialize the tag vocabulary first**: It is recommended to run [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) to initialize a controlled tag vocabulary before your first Literature Analysis. This allows the automatic tag regulation in the analysis pipeline to achieve maximum effectiveness.
:::

## Use Cases

- Quickly obtain a summary of key content when reading a new paper
- Collect the complete reference list of a paper
- Analyze citation context and citation intent of a paper

## Input Constraints

| Constraint Type | Description |
|---------|------|
| Input Unit | Attachment |
| Accepted Types | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| Per-parent limit | At most 1 attachment |
| Source selection | Parent-item selection takes precedence over attachments selected alongside it. Markdown is preferred over PDF. Files are ordered by earliest `createdAt` and then by stable filename; Markdown matching the earliest PDF basename is preferred before other Markdown. |

### Trigger Methods

- Directly select a PDF or Markdown attachment when the exact source matters
- Select the parent item to apply the deterministic source policy above; one source is processed per parent

## Execution Flow

```
1. Build Request
   └── Upload source file to the selected Skill-Runner or ACP backend
       └── Invoke skill_id: "literature-analysis"

2. Backend Processing
   └── Parse document content
       └── Generate four outputs:
           ├── digest.md          (Literature Digest)
           ├── references.json    (Reference List)
           ├── citation_analysis.json (Citation Analysis)
           └── literature_score.json (Literature Score)

3. Return Results
   └── Download bundle (zip)
       └── Contains result.json and artifacts/
```

### Execution Mode

Fully automatic, no user intervention required. Simply submit and wait for completion.

### Skip and Retry Behavior

- If all four valid artifacts exist, the workflow is skipped.
- If digest, references, and citation analysis exist but the score is missing or invalid, only the score is regenerated. The first three notes remain unchanged, and Tag Regulator does not run.
- If any of the first three artifacts is missing, the full analysis runs.

### Execution Configuration

- `execution.mode`: `auto` — Automatic execution, no user intervention required
- `skillrunner_mode`: `auto` — Non-interactive mode

## Estimated Duration

| Scenario | Estimated Time |
|------|---------|
| Standard reference format | 6-10 minutes |
| Non-standard reference format | 12-18 minutes |

Duration mainly depends on whether the reference format is standard — the more standardized the format (e.g., citations from ScienceDirect, IEEE, and other mainstream journals), the faster AI parsing will be. Paper length has a relatively minor impact.

## Outputs

After a complete execution, **4 Zotero Notes** are created or updated under the parent item:

### 1. Digest Note

- Type: `data-zs-note-kind="digest"`
- Content: HTML-rendered literature digest covering research background, methods, results, and conclusions

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_digest.webp" alt="Literature Analysis Digest Note" title="Literature Analysis Digest Note" loading="lazy" /><figcaption>Literature Analysis Digest Note</figcaption></figure>

:::info About Note Content
The content displayed in the note is **rendered** from backend data. Directly modifying the note content in Zotero **will not** change the actual backend data. To edit analysis results, use the [Export/Import Notes](#doc/workflows%2Fexport-import-notes) feature to export, modify, and then re-import.
:::

### 2. References Note

- Type: `data-zs-note-kind="references"`
- Content: References HTML table (#, Year, Title, Authors, Source, Locator)

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_references.webp" alt="Literature Analysis References Note" title="Literature Analysis References Note" loading="lazy" /><figcaption>Literature Analysis References Note</figcaption></figure>

### 3. Citation Analysis Note

- Type: `data-zs-note-kind="citation-analysis"`
- Content: Citation analysis report including citation context and citation intent classification

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_citation-analysis.webp" alt="Literature Analysis Citation Analysis Note" title="Literature Analysis Citation Analysis Note" loading="lazy" /><figcaption>Literature Analysis Citation Analysis Note</figcaption></figure>

### 4. Literature Score Note

- Type: `data-zs-note-kind="literature-score"`
- Content: Total score, five-star rating, confidence, confidence-adjusted score, and rubric dimensions; an optional radar chart is included when image capability is available
- Update strategy: A complete run updates the note with the same name; score-only mode repairs this note without rewriting the first three

## Parameters

| Parameter | Type | Description | Default |
|------|------|------|--------|
| `language` | string | Output language | `zh-CN` |
| `auto_tag_regulator` | boolean | Whether to automatically cascade [Tag Regulator](#doc/workflows%2Ftag-regulator) after literature analysis. **Recommended to enable** | `true` |
| `auto_tag_infer_tag` | boolean | When cascading tag regulation, whether to let AI infer new tags (only visible when `auto_tag_regulator` is enabled) | `true` |

`language` available values: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. Custom input is also supported.

## Model Recommendation

🔴 Models with **strong text comprehension** are recommended. If the backend supports subagent delegation (e.g., Claude Code, Codex), the analysis stages can be processed in parallel, significantly reducing total time.

## Dependencies

- **Backend**: Skill-Runner or ACP; select one in the workflow run settings
- **Skill**: The `literature-analysis` skill must be available to the selected backend

## Related Workflows

- [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) — Initialize a controlled tag vocabulary before your first analysis
- [MinerU](#doc/workflows%2Fmineru) — Convert PDF to Markdown first for best analysis quality
- [Interactive Literature Explainer](#doc/workflows%2Fliterature-explainer) — Dialogue with AI for deep literature understanding
- [Export/Import Notes](#doc/workflows%2Fexport-import-notes) — Export analysis artifacts for editing, or migrate between Zotero instances
- [Tag Regulator](#doc/workflows%2Ftag-regulator) — Run tag regulation independently (Literature Analysis can cascade automatically)
