## Context

Shared workflow steps reuse a workspace and allocate numbered namespaces. ACP stores its protocol state in runtimeDir. Pi reopens its prepared snapshot by recorded directory.

## Goals / Non-Goals

Keep one namespace per attempt. Preserve existing workspaces, delivery paths and golden data. No migration or duplicate writes.

## Decisions

Resolve shared paths at workspace creation. Retain ACP runtimeDir for protocol state and bind Pi to the shared directory. Count result and both audit roots when resuming. Restrict Pi log reclamation to its own log. Prefer current manifests when both layouts exist.

## Risks / Trade-offs

A mixed workspace can contain stale inputs. Exercise mixed-layout reuse, path privacy, quota, legacy recovery and offline replay. Rollback requires a reader that understands the new layout.
