## Why
The built-in Agent Skill Run panel selected and focused new tasks more narrowly than the ACP Skills and SkillRunner panels: only an interactive launch selected an owner, only once per request id per process, and a selection that stopped resolving left the panel empty. The narrow behaviour was written into the Pi Skill Run spec, so the gap was a contract difference rather than an accident.
## What Changes
Select every admitted owner, keep the sidebar opening and window focus for interactive launches only, drop the per-request focus de-duplication, and repair a selection that no longer resolves by falling back to the most recently updated remaining owner.
## Capabilities
### Modified Capabilities
- `pi-skill-run-integration`: New-task selection, sidebar foregrounding and selection fallback.
## Impact
Pi Skill Run coordinator, its Workspace surface and the Workspace sidebar facade. ACP Skills and SkillRunner are unchanged. No transcript, persistence or execution semantics change.
