# Host Bridge Prompt Injection

## Overview

This subsystem controls whether and how ACP agents access Zotero through the
Host Bridge during skill runs. It manages the full pipeline from workflow
manifest declaration to CLI injection materialization.

Design principles:

- **The `zotero-bridge-cli` wrapper skill is the sole source of Host Bridge
  command guidance.** Engine instruction files (CLAUDE.md, AGENTS.md, etc.)
  must not contain Host Bridge command snippets.
- Injection scope is controlled by the workflow manifest's `zoteroHostAccess`
  declaration.
- Write auto-approval is double-gated: the manifest must declare
  `allowWriteApprovalBypass: true` AND the user must explicitly enable
  auto-approve in the submit dialog or settings.

Seven modules implement this subsystem:

| Module | File | Role |
|--------|------|------|
| CLI injection materializer | `src/modules/hostBridge/cli/hostBridgeCliInjection.ts` | Creates `.zotero-bridge/` directory, profile, shims, env |
| Access option parser | `src/workflows/zoteroHostAccessOptions.ts` | `WorkflowRunOptions`, `required` resolution, runtime_options builder |
| Orchestrator | `src/modules/acp/skillRun/acpSkillRunnerOrchestrator.ts` | Resolves requirement, triggers injection, binds env to backend |
| Request adapter | `src/modules/acp/skillRun/acpSkillRunRequestAdapter.ts` | Injects `runtime_options.zotero_host_access` into ACP requests |
| Write auto-approval registry | `src/modules/hostBridge/permissions/hostBridgeWriteAutoApprovalRegistry.ts` | Registers and checks auto-approval scope |
| Permission manager | `src/modules/hostBridge/permissions/hostBridgePermissionManager.ts` | Routes permission requests by scope |
| Manifest declaration type | `src/workflows/types.ts` | `WorkflowExecutionSpec.zoteroHostAccess` |

---

## Workflow Declaration

Workflow manifests declare zotero host access intent in
`workflow.manifest.execution.zoteroHostAccess`:

```typescript
// src/workflows/types.ts
export type WorkflowExecutionSpec = {
  zoteroHostAccess?: {
    required?: boolean;                 // defaults to true
    allowWriteApprovalBypass?: boolean;  // defaults to false
  };
};
```

| Field | Default | Meaning |
|-------|---------|---------|
| `required` | `true` | Controls whether Host Bridge CLI is injected. `true` = inject; `false` = skip all injection. |
| `allowWriteApprovalBypass` | `false` | Allows write auto-approval. When `true`, the UI exposes an auto-approve option in the submit dialog. |

---

## Runtime Options Resolution

`buildZoteroHostAccessRuntimeOptions()` in
`src/workflows/zoteroHostAccessOptions.ts` (line 133) reads the manifest
declaration + user run options and produces the `runtime_options.zotero_host_access`
payload sent to ACP backends:

```typescript
{
  required: boolean,              // resolveWorkflowZoteroHostAccessRequired()
  auto_approve_writes?: true,     // only if extractAutoApproveZoteroWrites() returns true
}
```

### Key Functions

| Function | Line | Purpose |
|----------|------|---------|
| `resolveWorkflowZoteroHostAccessRequired()` | zoteroHostAccessOptions.ts:67 | Returns `declaration.required` if explicitly set, otherwise `true` |
| `extractAutoApproveZoteroWrites()` | zoteroHostAccessOptions.ts:47 | Returns `true` only if `workflowAllowsWriteApprovalBypass()` AND `runOptions.autoApproveWrites === true` |
| `buildWorkflowRunOptionsForUi()` | zoteroHostAccessOptions.ts:98 | Exposes UI options only when the workflow allows write bypass |
| `normalizeWorkflowRunOptions()` | zoteroHostAccessOptions.ts:77 | Parses raw `zoteroHostAccess` and `autoApproveWrites` into `WorkflowRunOptions` |

### SkillRunner Compatibility

`SKILLRUNNER_SUPPORTS_ZOTERO_HOST_ACCESS_RUNTIME_OPTIONS = false` (line 10).
For SkillRunner backend jobs, the plugin does not send
`runtime_options.zotero_host_access`. Instead, preparation translates required
Zotero host access into generic `runtime_options.env`:

```json
{
  "ZOTERO_BRIDGE_ENDPOINT": "http://<advertisedHost>:<pinnedPort>/bridge/v2",
  "ZOTERO_BRIDGE_TOKEN": "<task-bearer>",
  "ZOTERO_BRIDGE_CONNECTION_MODE": "local|remote",
  "ZOTERO_BRIDGE_SCOPE": "{\"kind\":\"skillrunner-run\",\"frontendScopeId\":\"<task-scope-id>\"}"
}
```

This path is separate from local ACP workspace injection. The SkillRunner
backend only needs to support `runtime_options.env`; it does not need to know
the Zotero-specific runtime option. `ZOTERO_BRIDGE_SCOPE` is generated per task
before dispatch. The Host associates the frontend scope with the SkillRunner
request when the backend assigns its request ID.

---

## Orchestrator Coordination

In `src/modules/acp/skillRun/acpSkillRunnerOrchestrator.ts`, the orchestrator resolves the
zotero host access requirement from the incoming ACP request's
`runtime_options.zotero_host_access`:

```typescript
function resolveZoteroHostAccessRequirement(args) {
  const declaration = args.request.runtime_options?.zotero_host_access;
  if (declaration && typeof declaration === "object") {
    return {
      required: typeof declaration.required === "boolean"
        ? declaration.required : true,
      autoApproveWrites: declaration.auto_approve_writes === true,
      source: "request",
    };
  }
  return { required: true, autoApproveWrites: false, source: "default" };
}
```

### `required: true` Path

1. Call `materializeHostBridgeCliRunInjection()` to create the `.zotero-bridge/`
   directory structure in the run workspace.
2. Call `applyHostBridgeCliEnvToBackend()` to inject environment variables into
   the backend configuration.
3. Expose the `zotero-bridge-cli` wrapper skill through the shared skill catalog.

### `required: false` Path

1. Skip all injection — no `.zotero-bridge/` directory is created.
2. No Host Bridge environment variables are injected.
3. A `"zotero-host-access-disabled"` event is recorded for diagnostics.
4. The backend runs without Host Bridge CLI access.

---

## CLI Injection Materialization

`materializeHostBridgeCliRunInjection()` in
`src/modules/hostBridge/cli/hostBridgeCliInjection.ts` (line 186) creates the following
directory structure in the run workspace:

```
<workspaceDir>/.zotero-bridge/
├── profile.json       # Host Bridge connection profile
├── README.md          # Runtime usage hints (agent-readable)
└── bin/
    ├── zotero-bridge       # POSIX shell shim
    └── zotero-bridge.cmd   # Windows cmd shim
```

This Host Bridge subtree is independent from ACP runner-owned result and audit
files. When multiple ACP skill runs share one workspace, those runner files are
stored under `result/<skillId>.n/` for results, `.audit/<skillId>.n/` for
shared inputs and snapshots, and `.acp/<skillId>.n/` for ACP diagnostics.
The Host Bridge profile layout does not change.

### Profile JSON

```typescript
// schema: zotero-bridge.profile.v1
{
  schema: "zotero-bridge.profile.v1",
  protocol: "host-bridge.v2",
  endpoint: string,
  auth: { type: "bearer", tokenEnv: "ZOTERO_BRIDGE_TOKEN" },
  scope: {
    kind: "acp-chat" | "acp-skill-run",
    requestId: string,
    runId: string,
    autoApproveWrites?: true,     // present only when auto-approve is enabled
  },
}
```

### Environment Variable Injection

| Variable | Value | Notes |
|----------|-------|-------|
| `ZOTERO_BRIDGE_PROFILE` | Path to `.zotero-bridge/profile.json` | Always set |
| `ZOTERO_BRIDGE_ENDPOINT` | Host Bridge REST endpoint | Available to authorized Python stages even when the CLI binary is missing |
| `ZOTERO_BRIDGE_TOKEN` | Host-issued task bearer | Bound to the normalized task scope and issuer |
| `ZOTERO_BRIDGE_SCOPE` | Task scope JSON | Send as `X-Zotero-Bridge-Scope` with the task bearer on capability, receipt and file requests |
| `PATH` / `Path` | Prepend `.zotero-bridge/bin` directory | Deduplicated merge |

Variables are injected into the backend instance via
`applyHostBridgeCliEnvToBackend()` (line 315), with special PATH merging that
prepends the shim directory without duplicating existing path entries.

---

## Write Auto-Approval

Write auto-approval allows ACP agents to perform Zotero write operations
(item updates, note creation, etc.) without user permission popups.

### Flow

1. Workflow manifest declares `allowWriteApprovalBypass: true`.
2. User enables `autoApproveWrites` in the submit dialog or workflow settings.
3. `materializeHostBridgeCliRunInjection()` calls
   `registerHostBridgeWriteAutoApprovalScope()` when `autoApproveWrites` is
   `true` (`hostBridgeWriteAutoApprovalRegistry.ts:10`).
4. The profile.json scope gains `autoApproveWrites: true`.
5. When a permission check runs, `isHostBridgeWriteAutoApprovalScope()`
   (`hostBridgeWriteAutoApprovalRegistry.ts:24`) verifies:
   - `scope.kind === "acp-skill-run"`
   - `scope.autoApproveWrites === true`
   - The backend `hostBridgeCli.autoApproveWrites === true`
6. If all checks pass, the permission prompt is bypassed and the write
   operation executes directly.

---

## Full Data Flow

```
Workflow Manifest
  └─ zoteroHostAccess: { required, allowWriteApprovalBypass }
       ↓
buildZoteroHostAccessRuntimeOptions()
  └─ runtime_options.zotero_host_access = { required, auto_approve_writes? }
       ↓
Local ACP path:
acpSkillRunRequestAdapter → ACP Request
       ↓
acpSkillRunnerOrchestrator.resolveZoteroHostAccessRequirement()
       ↓
  ┌─ required=true? ──────────────────────────────┐
  │                                                │
  ├─ materializeHostBridgeCliRunInjection()        │
  │   ├─ .zotero-bridge/profile.json               │
  │   ├─ .zotero-bridge/README.md                  │
  │   ├─ .zotero-bridge/bin/zotero-bridge          │
  │   └─ .zotero-bridge/bin/zotero-bridge.cmd      │
  ├─ applyHostBridgeCliEnvToBackend()              │
  ├─ registerHostBridgeWriteAutoApprovalScope()    │
  │   [if autoApproveWrites]                        │
  └─ expose zotero-bridge-cli wrapper skill        │
       ↓                                           ↓
  Backend has Host Bridge access           Backend runs without
  + env + auto-approval (optional)          Host Bridge CLI

Remote SkillRunner HTTP path:
runWorkflowPreparationSeam()
  └─ strip runtime_options.zotero_host_access
  └─ resolve remote Host Bridge endpoint
       ├─ manual hostBridgeAdvertisedHost override
       └─ SkillRunner GET /v1/runtime/network/client-address reflected client_ip
  └─ inject runtime_options.env
       ├─ ZOTERO_BRIDGE_ENDPOINT = remote LAN endpoint
       ├─ ZOTERO_BRIDGE_TOKEN = credential for this task scope
       ├─ ZOTERO_BRIDGE_CONNECTION_MODE = remote
       └─ ZOTERO_BRIDGE_SCOPE = {"kind":"skillrunner-run",...}
       ↓
SkillRunner backend injects env into job runtime
```

---

## Security Boundaries

| Rule | Rationale |
|------|-----------|
| Engine instruction files (CLAUDE.md, AGENTS.md) must not contain Host Bridge command snippets | The `zotero-bridge-cli` wrapper skill is the sole source of command guidance; duplicating it in instruction files creates a maintenance and audit hazard |
| Write auto-approval is double-gated (manifest + user confirmation) | Prevents workflows from silently enabling auto-approval without user consent |
| SkillRunner backends strip `zotero_host_access` runtime options | The backend receives generic env only; Zotero-specific request semantics stay in the plugin |
| SkillRunner Host Bridge approvals require `scope.kind === "skillrunner-run"` and a matching request id | Requests without a valid SkillRunner run scope continue through global approval |
| Token is passed through environment variable, not embedded in profile.json | Prevents accidental token leakage through file reads or logging |
