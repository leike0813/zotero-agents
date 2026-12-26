# Tasks

- [x] 1.1 Verify Conversation and Skill Run each expose one parent-only native subagent tool and children receive independent task context without parent history.
- [x] 1.2 Verify schema bounds: 1–16 tasks, unique IDs, at most four concurrent workers, ordered results and independent task failure.
- [x] 1.3 Verify workers reuse the parent lease and up to three immediately available background slots; exercise contention, cancellation and physical settlement/unknown state.
- [x] 1.4 Verify read scopes and declared write paths, exclusive temporary directories and library IDs; verify one approval per batch and automatic-mode write denial with read-only work continuing.
- [x] 1.5 Verify child capability filtering preserves active Skill restrictions and denies recursive shell/MCP control, further delegation and commit actions.
- [x] 1.6 Verify optional child model/reasoning selection and default inheritance from the parent's current turn selection.
- [x] 1.7 Verify progress and final ordered results share one tool-call record and child usage is included in parent accounting.
- [x] 1.8 Run focused owner/runtime tests and supported Zotero browser-host checks; leave any unrun host or failure evidence unresolved.
