## Why
Pi 1.11 reads performance.now during stream construction. A missing host API can collapse into model_failed and leave users unable to distinguish local initialization from remote rejection.
## What Changes
Supply the host clock and retain safe causal evidence. Add a regular Dashboard tab and direct Workspace navigation.
## Capabilities
### New Capabilities
- `builtin-agent-operations-dashboard`: Manage runs and inspect bounded evidence.
### Modified Capabilities
- `builtin-pi-runtime-spine`: Host clock for Pi streams.
- `pi-failure-contract`: Safe failure evidence.
- `pi-runtime-audit`: Bounded operations reads.
- `pi-conversation-integration`: Workspace diagnosis navigation.
## Impact
Plugin bootstrap, Pi execution, local rebuildable projections, Dashboard and Workspace. No SDK downgrade, transcript migration or automatic upload.
