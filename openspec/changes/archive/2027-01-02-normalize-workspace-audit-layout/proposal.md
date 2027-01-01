## Why

Pi inherits ACP directories and generic manifests share a directory with transport diagnostics. Workspace scans and recovery assume incompatible layouts.

## What Changes

Separate shared preparation files from ACP diagnostics. Place Pi logs in a dedicated subtree. Preserve recorded paths for recovery and exclude diagnostics from business delivery.

## Capabilities

### Modified Capabilities

- `acp-skillrunner-compatible-runner` — shared workspace layout.
- `pi-runtime-audit` — owner log location and retention.

## Impact

Workspace creation, artifact discovery, Skill inputs, Pi quota and diagnostics. The WF-01 v2 business contract stays unchanged.
