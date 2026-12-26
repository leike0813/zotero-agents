## Context
The SDK upgrade and native subagents remain separate changes. Their installed-host acceptance is not inferred from this work.
## Goals / Non-Goals
Explain failures, navigate to the right execution and expose existing safe controls. Keep authorization, replay and recovery in Workspace.
## Decisions
Use the Gecko clock independent of any window. Keep failure identity in the canonical transcript. Project bounded structural rows into the plugin DB, join existing owner metadata, paginate 50 rows and query only the active surface. Preserve provider and apply outcomes separately. Scope commands to the displayed owner and recheck before stopping. Reuse diagnostic export and the existing diagnostic mode.
## Risks / Trade-offs
Historical facts can be incomplete. Show gaps, isolate corrupt owners, and avoid inventing causes. Use production XPI verification in addition to fixture tests.
