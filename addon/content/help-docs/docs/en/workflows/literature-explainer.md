# Interactive Literature Explainer

## Purpose

Ask questions about a paper and request a study note on the parts you want to revisit.

:::tip Inspect the evidence
Answers are checked against source evidence. Citations and uncertainty flags let you inspect the basis and decide what to rely on.
:::

## Use Cases

- Encountering concepts or terminology you don't understand while reading a paper
- Wanting to dive deeper into a specific part of the paper (methods, experiments, derivations)
- Working with AI to trace the paper's reasoning and contributions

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
       └── Invoke skill_id: "literature-explainer"

2. Backend Processing
   └── Launch interactive mode
       └── Open Dashboard chat panel

3. User Interaction
   └── Converse with AI in Task Dashboard
       └── Send messages, view replies

4. End Conversation
   └── Tell the agent when you are ready to finish.
```

### Interaction Flow

1. After the workflow starts, the Task Dashboard automatically opens the chat panel
2. Type questions or instructions in the chat input
3. AI replies are displayed in real-time in the panel
4. Ask for a study note if you want to keep one.
5. Tell the agent when you are ready to finish.

## Estimated Duration

Depends on the number of conversation turns. Literature loading and initialization takes approximately 1-2 minutes, after which the conversation proceeds in real-time.

## Model Recommendation

🟡 Models with **web search capability** are recommended. Literature Explainer has a built-in evidence verification mechanism — if the model can search the web to verify citations and facts in the paper, verification quality improves significantly. When web access is unavailable, the verification feature is severely limited, but reasoning and Q&A based on literature content is still possible.

## Outputs

When the completed run returns a study note, Zotero adds it under the parent item. Each note is saved separately.

- Type: `data-zs-note-kind="conversation"`
- Content: Q&A history (HTML format), which can be kept as study notes

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Literature Explainer Study Note" title="Literature Explainer Study Note" loading="lazy" /><figcaption>Literature Explainer Study Note</figcaption></figure>

## Parameters

| Parameter | Type | Description | Default |
|------|------|------|--------|
| `language` | string | Conversation language | `zh-CN` |

Available values: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. Custom input is also supported.

## Dependencies

- **Backend**: Skill-Runner or ACP; select one in the workflow run settings
- **Skill**: The `literature-explainer` skill must be available to the selected backend

## Related Workflows

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — Automatically generate literature digests (recommended to run first)
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — Generate a structured deep reading view
