# ACP/SkillRunner Contract Parity

## Overview

This subsystem ensures that ACP agent skill runs satisfy the same contract
constraints as SkillRunner backend jobs. It spans skill discovery, materialization,
schema validation, output convergence, and result-file fallback — the full
pipeline from skill directory scan to the final result envelope.

Eight modules implement this pipeline:

| Module | File | Phase |
|--------|------|-------|
| Skill Registry | `src/modules/workflow/catalog/pluginSkillRegistry.ts` | Scan, validate, register |
| Skill Materializer | `src/modules/acp/skillRun/acpSkillMaterializer.ts` | Orchestrate materialization |
| Thin Proxy Materializer | `src/modules/acp/skillRun/acpThinProxySkillMaterializer.ts` | Generate proxy SKILL.md |
| Reference Rewriter | `src/modules/acp/skillRun/acpSkillReferenceRewriter.ts` | Path rewriting + patch blocks |
| Schema Asset Resolver | `src/modules/acp/skillRun/acpSkillSchemaAssets.ts` | Input/parameter schema resolution |
| Output Convergence | `src/modules/acp/skillRun/acpSkillOutputConvergence.ts` | JSON extraction, classification, result write |
| Output Validator | `src/modules/acp/skillRun/acpSkillOutputValidator.ts` | Final payload schema check + repair prompt |
| Result File Fallback | `src/modules/acp/skillRun/acpSkillResultFileFallback.ts` | Disk-based result recovery |

## Topic synthesis delivery

The completed topic gate returns local `output` with absolute paths and a
separate `managed_output` for ACP and Pi. Its manifest and final candidate
refer to workspace-relative files. For file-backed results ACP places the
unchanged business object at the assigned result path in the ZIP, includes
the manifest and every declared file, uploads the ZIP and submits its
`managed_file` reference. Pi submits the object directly and the Host copies
the declared files. Core and finalization steps use the acquired
`input.handoff.db_path` for the first gate query. Both routes validate the
submitted paths and the Host reads the managed candidate before applying
the topic.

## Research export and manuscript framing

Both Skills write absolute file references for local consumers. Their output
schemas designate the fixed archive name with `x-managed-manifest-path`.
The managed business object references this name relative to the workspace.
Pi converts the local manifest in memory, resolves each public file and
stages the checked copy. ACP packages the converted copy before upload.
The original remains available locally. Host validation of received ZIPs
requires relative paths even for these two Skills.

## SkillRunner workflow delivery

On workflow dispatch the plugin requests `skillrunner.workflow-delivery.v1`
at `POST /v1/system/handshake`. A backend opts in with `supported: true`.
Stock v0.7.9 and older backends without that capability use their existing job
and REST result or bundle paths. Recovery follows the assignment saved with
the run. A successor to a managed step requires the capability at dispatch.

For an opted-in backend, `POST /v1/jobs` carries
`runtime_options.workflow_delivery` with `protocol` and `execution_ref`.
The backend must keep `runtime_options.env` private to that run. For its MCP
connection, replace the trailing `/bridge/v2` in `ZOTERO_BRIDGE_ENDPOINT`
with `/mcp`, set `Authorization: Bearer <ZOTERO_BRIDGE_TOKEN>`, and pass
`ZOTERO_BRIDGE_SCOPE` unchanged as `X-Zotero-Bridge-Scope`. Concurrent runs
on the same engine need independent credentials. Auto jobs send
`no_cache: true` because a cached job would reuse a different assignment.

The backend must instruct both installed and uploaded Skills to submit the
business result for their assigned reference and follow the receipt's
`nextAction`. A successful receipt permits the agent to emit its backend
completion marker. The Host validates the business result against the Skill
schema. The backend validates its separate run-control output. On terminal
observation the plugin reads the original receipt and protected bundle.
Waiting for user input, authentication, and the backend's actual terminal
state still use REST. A successful Host apply survives a later backend failure.
Steps that require that backend workspace pause if its source run failed or was
canceled. A backend that has lost the workspace can also return
`workspace_missing` or `workspace_not_found` as the error code during job
creation or in the terminal job state. The sequence saves the affected step
and reason. Re-observing the completed predecessor preserves the pause.

## Pipeline Overview

```text
Skill Directory Scan
  ↓
Registry Snapshot (entries + diagnostics)
  ↓
Resolve Requested Skill
  ↓
Build Shared Skill Catalog
  ↓
Materialize Proxy Skills
  ├── thin proxy (default): rewrite references + inject instruction blocks
  └── Hermes family: skip materialization
  ↓
Schema Asset Resolution (input / parameter)
  ↓
ACP Prompt Session (run execution)
  ↓
Output Convergence
  ├── extract JSON candidate from assistant text
  ├── classify: final / pending / invalid
  └── if invalid → Result File Fallback
  ↓
Output Schema Validation (final check)
  ↓
Write Result Envelope
```

---

## Skill Registry

`src/modules/workflow/catalog/pluginSkillRegistry.ts`

Scans plugin skill directories (`skills/` for user skills, `skills_builtin/` for
builtin skills) and produces a validated, deduplicated registry snapshot.

### Entry point

```typescript
async function scanPluginSkillRegistry(
  options?: PluginSkillRegistryScanOptions,
): Promise<PluginSkillRegistrySnapshot>
```

### Validation sequence per candidate directory

1. `SKILL.md` must exist
2. `runner.json` must be valid JSON, pass the vendored Skill Runner manifest
   meta-schema, and pass `validateRunnerManifestShape()`
3. Declared or fallback schema assets (input, parameter, output) must pass
   resolution, their corresponding vendored Skill Runner meta-schema, and
   `compileSkillJsonSchema()`
4. Identity must be consistent across `SKILL.md` frontmatter and `runner.json`

Runtime-option configuration is upstream of this pipeline. An unspecified mode,
model, or reasoning value sends no configuration override and keeps the backend
session default, and an explicit value the backend rejects fails the run before
the first prompt. Such a failure is a backend configuration error and stays out
of the result-file fallback, output validation, and output repair paths above.

Startup and recovery apply explicit mode and raw model before validating reasoning
against the updated live configuration. Missing reasoning choices or setters fail
with `provider_profile_option_unavailable`, preserving the option, value, model and
mode context; backend RPC errors propagate unchanged and prevent the first prompt.

Offline reasoning catalogs belong to a complete raw model ID, effective mode,
backend configuration fingerprint and parent catalog revision. The cache keeps at
most 16 contexts. Age and stale status indicate that a manual refresh is due;
existing cached choices remain usable. Unknown metadata and an authoritative
absence of reasoning are distinct. Legacy fields prove only their recorded
current context. Workflow forms read the full backend model cache and filter
providers locally; opening or changing a selection never probes. Missing reasoning
for the selected context disables that field and leaves it unspecified. Manual
refreshes preserve draft ownership and never send prompts. Settings projection
and static provider validation use the same context-bound choices.

The vendored Skill Runner meta-schema snapshots live under `src/schemas/skill/`.

### Deduplication

User skills shadow builtin skills by `skillId`. When a user skill and a builtin
skill share the same `skillId`, the builtin entry is discarded and a
`skill_shadowed` diagnostic is emitted.

### Output shape

```typescript
type PluginSkillRegistrySnapshot = {
  entries: PluginSkillRegistryEntry[];
  entriesById: Record<string, PluginSkillRegistryEntry>;
  diagnostics: PluginSkillRegistryDiagnostic[];
};
```

Each entry includes `skillId`, `description`, `sourceKind` (`"user"` |
`"builtin"`), `sourceDir`, `checksum`, and per-entry diagnostics.

---

## Skill Materialization

Two-layer architecture: a top-level orchestrator and a thin-proxy generator.

### Top-level Materializer

`src/modules/acp/skillRun/acpSkillMaterializer.ts`

```typescript
async function materializeAcpSkill(args: {
  registry: PluginSkillRegistrySnapshot;
  requestedSkillId: string;
  injectionPlan: AcpSkillInjectionPlan;
  workspaceDir: string;
  resultJsonPath: string;
  inputManifestPath: string;
  catalogRootDir?: string;
  executionMode?: string;
}): Promise<AcpSkillMaterializationResult>
```

Flow:
1. Build a `sharedSkillCatalog` from registry entries (excluding the requested
   skill itself).
2. If the agent family is `hermes`, skip thin proxy materialization entirely.
3. Otherwise, call `materializeAcpThinProxySkills()`.
4. Read `runner.json` from the requested skill's source directory.

The result includes `primarySkillDir`, `runnerJson`, `sharedSkillCatalogPath`,
`proxySkillRoots`, `proxySkillCount`, `outputContractDetailsMarkdown`,
`resourceRewriteWarnings`, and diagnostics.

`resultJsonPath` and `inputManifestPath` are concrete absolute paths allocated
by the ACP runner for the current skill run. They must not be treated as fixed
workspace-relative locations. When a workflow reuses one ACP workspace, these
paths are isolated under provider-owned namespaces such as
`result/<skillId>.n/result.json` and `.audit/<skillId>.n/input_manifest.json`.
Both ACP and built-in Pi store `prepared-skill-run.json` in that shared audit
namespace. Only ACP creates `.acp/<skillId>.n/` for protocol diagnostics,
transcripts and recovery context. Pi records its shared audit directory for
snapshot recovery. Reopening a run uses its recorded paths. Reuse allocates
the next number across all three roots, including legacy ACP manifests.

Pi owner logs live at `.audit/pi/audit.ndjson`. An existing legacy
`runtime-audit/audit.ndjson` continues in place if no current log exists.
The workspace quota counts both locations once. Log compaction targets
only the selected log and preserves the prepared run and input files.

### Thin Proxy Materializer

`src/modules/acp/skillRun/acpThinProxySkillMaterializer.ts`

```typescript
async function materializeAcpThinProxySkills(args: {
  catalog: AcpSharedSkillCatalog;
  requestedSkillId: string;
  injectionPlan: AcpSkillInjectionPlan;
  workspaceDir: string;
  resultJsonPath: string;
  inputManifestPath: string;
  executionMode?: string;
}): Promise<AcpThinProxyMaterializationResult>
```

For each catalog entry:
1. Read the original `SKILL.md`.
2. Rewrite resource references to absolute paths via
   `rewriteAcpSkillReferences()`.
3. Inject runtime enforcement, output format, execution mode, and resource
   mapping instruction blocks via `insertAcpSkillProxyPatchBlock()`.
4. Write the proxy `SKILL.md` and a `zotero-skill-proxy.json` manifest into
   the workspace.

Skills requiring `requiresFullSnapshot: true` are handled by full directory
copy instead of proxy generation.

### Reference Rewriter

`src/modules/acp/skillRun/acpSkillReferenceRewriter.ts`

```typescript
function rewriteAcpSkillReferences(args: {
  skillId: string;
  skillRoot: string;
  skillMdContent: string;
}): AcpSkillReferenceRewriteResult

function insertAcpSkillProxyPatchBlock(args: {
  rewrittenSkillMd: string;
  headerPatchBlock?: string;
  footerPatchBlock?: string;
  patchBlock?: string;
}): string
```

Rewrites `{{skill_dir}}` placeholders and bare path prefixes (`assets/`,
`scripts/`, `references/`) to absolute filesystem paths. The proxy patch block
injection is idempotent — it skips insertion if the
`zotero-skills-acp-thin-proxy` marker already exists.

---

## Schema Asset Resolution and Validation

### Schema Asset Resolver

`src/modules/acp/skillRun/acpSkillSchemaAssets.ts`

Three schema keys: `input`, `parameter`, `output`.

```typescript
async function resolveAcpSkillSchemaAsset(args: {
  skillDir: string;
  runnerJson: Record<string, unknown>;
  schemaKey: AcpSkillSchemaKey;
}): Promise<AcpSkillAssetResolution>
```

Resolution strategy:
1. Check `runnerJson.schemas.<key>` for a declared relative path.
2. If declared path exists and is valid, use it.
3. Otherwise, fall back to `assets/<key>.schema.json`.
4. If no schema file is found, return a resolution with an issue code
   (`missing_declaration`, `target_not_found`, etc.).

Request-time validation:

```typescript
async function validateAcpSkillRunRequestAgainstSchemas(args: {
  request: AcpSkillRunRequestV1;
  runnerJson: Record<string, unknown>;
  skillDir: string;
  workspaceDir: string;
}): Promise<AcpSkillRunSchemaValidationResult>
```

Schema compilation:

```typescript
function compileSkillJsonSchema(args: {
  schema: Record<string, unknown>;
  schemaKey: AcpSkillSchemaKey;
}): string[]  // empty array = valid, strings = schema errors
```

Custom annotation validation:

```typescript
function validateSkillSchemaAnnotations(args: {
  schema: Record<string, unknown>;
  schemaKey: AcpSkillSchemaKey;
}): void  // throws on invalid annotations
```

Recognized annotations:
- `x-input-source` — marks a field as sourced from selection context or
  workspace files
- `x-type` — type constraint for file-backed inputs

### Builtin producer contract verification

`tests/workflows/builtin-skill-request-contracts.test.ts` discovers workflows from
production package declarations and requires executable scenarios for every
Skill-producing workflow, including debug workflows. It calls the production
settings normalizer, request builders, ACP job adapter, sequence expansion and
request schema validator. External Agent execution is replaced with synthetic
handoffs; handoffs used by later steps are checked against Skill output schemas.
Local file inputs use temporary files and the existing Zotero mock.

Run it with:

```shell
node --import tsx node_modules/mocha/bin/mocha tests/workflows/builtin-skill-request-contracts.test.ts --require tests/setup/zotero-mock.ts
```

The existing `workflow-engine` Node shard includes this suite. Scenarios exercise
defaults and explicit values, planned/ad-hoc topic entry, update inheritance,
analysis tagging and score-only execution, translation/alignment reuse, metadata
preflight and conditional debug steps. A nonempty input or parameter namespace
without a resolvable schema fails the suite. Empty namespaces without schemas are
reported as unused; pass-through and HTTP workflows are reported separately.
These categories do not count as validated Skill boundaries.

This evidence ends at Skill request admission. Synthesis protocol entry,
recursive structure, TS/Rust execution and workflow persistence evidence measure
later boundaries and cannot establish that a workflow request reaches its first
Agent prompt. A green Python runtime test also does not establish ACP admission.

The topic renderer owns planned/ad-hoc parameter schema definitions. Preparation
requires `plannedTopicId` only in planned mode and `topicSeed` otherwise; inactive
selector strings may be empty. Core and finalization accept inherited entry
fields without imposing preparation's conditional requirements. Update
preparation still requires a nonempty `topicId`. Tag Bootstrapper declares its
optional string `tag_note_language`; omission keeps its existing language default.

Schema rejection strings include offending additional/missing property paths,
with JSON Pointer escaping, without including submitted values.

### Output Validator

`src/modules/acp/skillRun/acpSkillOutputValidator.ts`

```typescript
async function validateAcpSkillFinalPayload(args: {
  payload: unknown;
  runnerJson: Record<string, unknown>;
  primarySkillDir: string;
}): Promise<AcpSkillOutputValidationResult>
```

Returns `ok: true` with the validated payload, or `ok: false` with schema
errors. When validation fails, the caller can generate a repair prompt:

```typescript
function buildAcpSkillOutputRepairPrompt(args: {
  executionMode: string;
  previousCandidate?: string;
  errors: string[];
  repairRound: number;
  maxRepairRounds: number;
  outputContractDetails?: string;
}): string
```

The repair prompt includes the previous candidate text, the validation errors,
and output contract details, instructing the LLM to fix its output.

---

## Output Convergence

### Convergence Loop

`src/modules/acp/skillRun/acpSkillOutputConvergence.ts`

```typescript
async function convergeAcpSkillTurnOutput(args: {
  assistantText: string;
  executionMode?: string;
  runnerJson: Record<string, unknown>;
  primarySkillDir: string;
}): Promise<AcpSkillOutputConvergenceResult>
```

Classification of the LLM output:

| Result kind | Condition | Next step |
|-------------|-----------|-----------|
| `final` | Contains `__SKILL_DONE__: true` and payload passes schema validation | Write result envelope |
| `pending` | Interactive mode — contains `__SKILL_DONE__: false` with `message` and `ui_hints` | Show UI, wait for user reply |
| `invalid` | Parse failed or schema validation failed | Trigger result file fallback or repair loop |

JSON extraction strategies (`extractAcpSkillTurnJsonCandidate`):

1. **Direct parse** — try `JSON.parse()` on the raw text
2. **Fenced code block** — extract content from ` ```json ` blocks
3. **Balanced-brace heuristic** — find the first `{` and matching `}` in
   non-whitespace text

### Result Envelope

```typescript
async function writeAcpSkillRunnerResultEnvelope(args: {
  resultJsonPath: string;
  resultJson: Record<string, unknown>;
}): Promise<void>
```

Writes the final result JSON as a pretty-printed file to the run's recorded
`resultJsonPath`. This is the runner-owned envelope; skill business code should
not write it directly.

---

## Result File Fallback

`src/modules/acp/skillRun/acpSkillResultFileFallback.ts`

When the convergence loop fails to produce a valid result from assistant text,
this module recovers the payload from files written by the skill's own runtime
on disk.

```typescript
async function resolveAcpSkillResultFileFallback(args: {
  skillId: string;
  runnerJson: Record<string, unknown>;
  workspaceDir: string;
  rootResultCreatedAt?: number;
  validator: (payload: unknown) => Promise<AcpSkillOutputValidationResult>;
}): Promise<AcpSkillResultFileFallbackResolution>
```

Flow:
1. Read `runnerJson.entrypoint.result_json_filename` to determine the expected
   result file name pattern.
2. Search the workspace directory for matching files, excluding runner-owned
   `result/`, `.audit/`, `.acp/` and legacy `runtime-audit/` subtrees.
3. Select the newest candidate and validate it against the output schema using
   the provided validator function. With `rootResultCreatedAt`, only consider
   the expected root file with an mtime at or after run creation.
4. Return the best candidate's payload with warning codes.

Pi ACP retry notices are visible in the session transcript. The workflow
candidate contains the remaining assistant content. A Pi `end_turn` with no
candidate uses the prompt failure path after eligible file recovery. This avoids
sending output repair requests for a turn that produced only progress updates.

Explicit Connect checks the same request's workspace root for a validated final
result before an automatic continuation prompt. A recovered Pi connection may
remain available until the existing hard timeout when `end_turn` arrived before
the result. Connect on that retained connection checks the file again. Applying
a late result uses the existing serialized recovery and workflow apply path.

Warning codes:

| Code | Meaning |
|------|---------|
| `OUTPUT_RECOVERED_FROM_RESULT_FILE` | Successfully recovered from a result file |
| `OUTPUT_RESULT_FILE_MULTIPLE_CANDIDATES` | Multiple candidates found; best was selected |
| `OUTPUT_RESULT_FILE_INVALID_JSON` | File contained unparseable content |
| `OUTPUT_RESULT_FILE_SCHEMA_INVALID` | File contents failed output schema validation |
| `OUTPUT_RESULT_FILE_DECLARED_NOT_FOUND` | Declared filename not found in workspace |

---

## Pipeline Integration

| Phase | Input | Output | Key Function |
|-------|-------|--------|-------------|
| Registry Scan | Skill directories | `PluginSkillRegistrySnapshot` | `scanPluginSkillRegistry()` |
| Materialization | Snapshot + skillId | `AcpSkillMaterializationResult` | `materializeAcpSkill()` |
| Schema Resolution | runnerJson + skillDir | Schema paths + validation result | `resolveAcpSkillSchemaAsset()`, `validateAcpSkillRunRequestAgainstSchemas()` |
| Output Convergence | Assistant text + runnerJson | `AcpSkillOutputConvergenceResult` | `convergeAcpSkillTurnOutput()` |
| Result File Fallback | Workspace dir + runnerJson | `AcpSkillResultFileFallbackResolution` | `resolveAcpSkillResultFileFallback()` |
| Output Validation | Candidate payload + runnerJson | `AcpSkillOutputValidationResult` | `validateAcpSkillFinalPayload()` |

---

## Assistant Workspace publication parity

ACP Skills and ACP Chat use the same Workspace transcript region, page, item,
mutation, publication, acknowledgement, and receiver vocabulary. ACP Skills
`progress` maps to the shared `message-counts` region and `runtime-options`
maps to `composer`; transcript events are normalized at the store seam and
processed by the same boundary projection used by Chat.

The Skills run store and persistence format remain Skills-specific. That
difference ends at the adapter boundary: no Skills-only transcript field,
revision state machine, page continuity rule, or browser apply path exists.
Indexed page readiness is independent from full mirror hydration, so a ready
page is renderable while cold mirror hydration continues in the background.

Both producers use the same before/after item projector. New items become
`upsert_item`; text growth becomes suffix-only `append_text`; stable items
become minimal `patch_item`; removal becomes `delete_item`. Mutations,
initialization snapshots, page transitions, and rebase share one
owner-scoped coordinator lane, and only terminal child acknowledgement advances
that lane.

The browser path is also identical: one FIFO waits behind owner-first full
snapshots, one receiver owns continuity and idempotence, and one renderer effect
updates the affected row. Append followed by finalization is evaluated against
the preceding mutation result, so the final patch cannot overwrite newly
appended text. Full-page clone/reindex and transcript revision in DOM order
identity are not part of steady publication. Shell delivery and acknowledgement
are scoped to the current child document generation for both surfaces.

Item and row identity are deliberately separate on both surfaces. Domain pages
and mutations expose only `itemId`, `itemKind`, and `status`; ordinary
presentation rows use `rowKey=item:<itemId>`, while a bubble tool run uses
`rowKey=tool-run:<firstItemId>` and declares every represented `itemId`.
Chat and Skills share the same bounded selected-page model, structural keyed
reconciler, direct typed message-count renderer, render failure/rebase rule,
and dirty-row measurement path. A steady structural mutation never falls back
to a full transcript or panel render.

Workspace task cards do not project raw run status directly. Their primary
state comes from `resolveAcpSkillRunWorkflowTaskState`; backend status, apply
state, recovery, connection, attention, and selected-run lifecycle remain
independent. Missing values remain absent rather than borrowing another axis.
