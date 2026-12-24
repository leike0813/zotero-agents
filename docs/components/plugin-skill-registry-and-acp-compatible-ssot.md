# Plugin Skill Registry And ACP SkillRunner-Compatible SSOT

This document defines the governance model for plugin-side skill assets and ACP SkillRunner-compatible workflow execution.

## Core Contract

Workflows continue to emit `skillrunner.job.v1`. ACP compatibility is a provider/backend implementation detail, not a workflow authoring concern.

The plugin owns a shared skill registry that can discover plugin-side skills from:

- official content root: installed subscription skills under `content/official/skills`
- `skills/`: user skills

User skills override official skills when the same skill id exists in both roots. Dev-local skills sit between official and user sources; debug mode only controls whether debug-only entries are visible. SkillRunner backend-installed skills still execute by default unless a later explicit override policy requests plugin-side skill assets.

## Registry Scope

The registry is shared infrastructure. It discovers plugin-side skills and records diagnostics. It does not itself execute skills, patch `SKILL.md`, or create run workspaces.

## Built-in Pi

Conversation takes the effective registry at the start of a user turn. A Skill Run takes it at admission. Both exclude the reserved XPI Host Bridge bundle. A candidate contributes its registered ID and the complete top-level YAML string `description` from `SKILL.md`. The prompt escapes this value as a JSON string, preserving folded and literal line breaks. An empty, missing or non-string value leaves only the ID. Runner metadata supplies no fallback. An unreadable tree, unsafe link or invalid frontmatter affects its own candidate.

Pi consumes the selected directory and inventory directly through `prepareSkillRunJob`. ACP retains its shared catalog and task wrappers. Both use the v1 inputs, prepared schema and finalization contract. In Pi the prepared main package alone owns result submission and Workflow writeback.

`skill({name})` commits the instruction text and package identity in the owner's transcript. The prepared main package already has its own durable snapshot. Preparation projects these instructions once per request, with the main contract first. Compaction covers history while retaining the activation facts. A changed or missing package leaves the original instructions in context and blocks access to that package's files and runtime.

The native file tools resolve `skill://<id>/<relative-path>` against the activated inventory. A Shell command can bind one package through its `skill` argument. The process receives the verified root and any prepared interpreter after normal execution approval. See [Pi runtime acceptance](../dev/pi-runtime-acceptance.md) for recovery and platform checks.

## ACP-Compatible Runner Behavior

For ACP SkillRunner-compatible backends, the plugin consumes the same `skillrunner.job.v1` request and executes it through an isolated ACP task session and workspace. ACP chat continues to use `acp.prompt.v1`; chat launch behavior and backend profile command/args are not changed by workflow runs.

The runner resolves plugin-side skill assets, materializes them into run-local agent skill roots, injects a minimal SkillRunner-compatible run contract into the materialized `SKILL.md`, validates the runner-owned result JSON envelope recorded in `resultJsonPath`, and returns a normal `ProviderExecutionResult` for existing workflow `applyResult()` hooks. Business scripts should write package fallback files when needed; they must not hand-write the runner-owned result envelope.

ACP-compatible runs synthesize effective runtime options from these sources,
with later numbered sources overriding earlier numbered sources:

1. `runner.json.runtime.default_options`
2. request payload `runtime_options`
3. submit-time provider runtime options (`providerOptions`)

For `hard_timeout_seconds`, only positive integers are valid; if none of those
sources provides a valid value, the ACP compatibility layer falls back to
`1200` seconds. The synthesized effective options control local ACP execution
behavior but do not mutate the original submitted request payload.

`hard_timeout_seconds` is implemented as a local recoverable connection guard:
the timer starts at the ACP prompt-ready boundary, disconnects locally on
expiry, finalizes already-drained transcript content before appending the
timeout status item, and leaves the remote session recoverable. It must not mark
the run `failed` or `canceled`.

## Registry Entry

An effective plugin skill entry records:

- `skillId`
- `sourceKind`: `official`, `dev-local`, or `user`
- `sourceDir`
- `skillMdPath`
- `runnerJsonPath`
- `checksum`
- `diagnostics`

A skill is valid for the registry only when it has both `SKILL.md` and `assets/runner.json`.

## Future SkillRunner REST Behavior

For SkillRunner REST backends, future execution should:

1. Query backend skill catalog.
2. Use the backend-installed skill when present.
3. Use plugin-side skill assets through SkillRunner temporary skill upload only when the backend lacks the skill or an explicit override requests plugin assets.

## ACP Agent Skill Roots

ACP agents use different local skill discovery roots. The compatibility layer resolves an `AcpAgentFamily` from explicit backend override, backend id/displayName, command/args, then fallback.

Default run-local roots:

- `codex`: `.agents/skills`, `.codex/skills`
- `claude-code`: `.agents/skills`, `.claude/skills`
- `opencode`: `.agents/skills`, `.opencode/skills`
- `gemini-cli`: `.agents/skills`, `.gemini/skills`
- `qwen-code`: `.agents/skills`, `.qwen/skills`
- `kilo`: `.agents/skills`, `.kilo/skills`
- `codebuddy`: `.agents/skills`, `.codebuddy/skills`
- `kimi-code`: `.agents/skills`, `.kimi-code/skills`
- `hermes`: no project skill roots
- `unknown`: `.agents/skills`

Backend profiles may declare `acp.agentFamily` or `acp.skillRoots` to override
inference. ACP SkillRunner-compatible runs use configured `acp.skillRoots` in
place of family defaults. ACP Chat uses the stable union of family defaults and
additional `acp.skillRoots` from every configured ACP backend, including
disabled profiles, because all Chat conversations share one agent workspace.
The Chat workspace reconciles only manifest-owned whitelist directories when
that configured union shrinks.

## Runtime Dependency Injection

At plugin startup, the shared platform layer resolves `uv`, Python, `node`, `npm`, and `npx` once and keeps the result in memory for the current Zotero lifecycle. If a skill declares `runtime.dependencies`, the ACP-compatible runner uses that startup result to choose a dependency strategy. When `uv` is available, the runner probes `uv run --isolated --with ... -- python --version`; on success, that workflow run launches ACP through `uv run --isolated --with ... -- <backend command> <backend args>`. Hermes retains its configured launch because it owns its Python runtime. If `uv` is unavailable but Python is available, the runner verifies the declared dependencies are already available in that Python environment and then launches the configured backend unchanged. Failures remain `runtime_dependencies_injection_failed`, with readiness and strategy identifying uv preparation failures or system Python missing-package failures.

`acpRuntimeDependencyPreparation.ts` owns serial preparation and context-safe in-flight sharing. Context identity includes the resolved executable, normalized launch arguments, cwd and effective subprocess environment. Each waiter has an independent cancellation signal and a fifteen-minute total budget that includes queueing and the existing single nonzero-exit retry. Foreground work takes priority over pending background work. After the work deadline, bounded termination and output collection may take up to 1.1 seconds. Completed results are removed; uv's persistent cache accelerates later probes, while each task remains responsible for verifying its own execution context.

After plugin initialization, `acpRuntimeDependencyWarmup.ts` consumes the workflow registry's effective catalog and enabled ACP backends. It reads each declared Skill's `runner.json`, deduplicates dependency sets per backend environment, and prepares them in the managed `runtime/cache/acp-dependencies` directory with `uv run --isolated --no-project`. Workflow rescans and backend preference changes cancel obsolete background waiters and reconcile current inputs. Startup does not wait for dependency work; individual failures are logged and later Skills continue. No uv means no startup preparation. Dynamic hook-created Skills are prepared when requested; discovery does not execute hooks.

Normal and recovered runs pass setup cancellation into preparation before opening an ACP session. The audit timeline records the actual dependency result and severity. Timeout diagnostics include bounded stdout/stderr tails, per-attempt outcomes and termination evidence. Shutdown removes warmup observers, cancels waiters and bounds process cleanup; late results cannot publish readiness for a canceled owner.

The shared one-shot subprocess interface accepts optional `signal` and `outputLimitChars`. `canceled` is distinct from `timed_out`. Mozilla and Node adapters capture incremental output so timeout and cancellation retain evidence from pipes that have not reached EOF. Output limits are opt-in; callers that omit them retain complete output. The timeout covers adapter resolution, asynchronous launch and execution; a handle arriving after timeout/cancellation is terminated. The live Zotero platform suite covers stdout/stderr capture across timeout and cancellation.

File-flow optimizations are allowed inside the compatibility layer. ACP execution may pass local file paths via an internal manifest and may read result directories directly through an internal bundle reader, but it must not change the workflow-facing `upload_files`, `input`, `parameter`, or `fetch_type` fields.

## SkillRunner Alignment Anchors

Future ACP materialization must reference:

- `references/Skill-Runner/server/services/orchestration/run_skill_materialization_service.py`
- `references/Skill-Runner/server/services/skill/skill_patcher.py`
- `references/Skill-Runner/docs/output_contract_prompt_injection_ssot.md`
- `references/Skill-Runner/server/assets/templates/run_execution_instructions.md.j2`
- `references/Skill-Runner/server/services/orchestration/run_bundle_service.py`

Any deliberate deviation from SkillRunner behavior must be documented as a compatibility-layer difference.

## Maintenance Rules

Update this SSOT when:

- plugin skill root rules change
- registry validation rules change
- SkillRunner temporary upload behavior is implemented
- ACP SkillRunner-compatible execution is implemented
- `skillrunner.job.v1` compatibility assumptions change
- ACP agent skill roots or uv dependency injection rules change
