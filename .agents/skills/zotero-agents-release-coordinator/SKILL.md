---
name: zotero-agents-release-coordinator
description: Coordinate Zotero Agents plugin and Content Package releases, validation and recovery. Use for release preparation, publication, audits or separately requested Gitee synchronization.
---

# Zotero Agents Release Coordinator

Use this skill from the repository root.

This skill is the release gatekeeper for Zotero Agents. It coordinates local
checks, content feed publication, Host Bridge release-set publication, GitHub
synchronization, plugin release execution, and failed-release recovery.
Content distribution includes the enabled mirrors. Plugin releases and
Host Bridge receipts remain independent of mirror availability.

## Runtime Model

- Gate script: `scripts/release-coordinator-gate.ts`
- State source: git refs, `package.json`, `content-package.version.json`, remote
  tags, GitHub release state, and user-confirmed gate evidence
- Read-only references:
  - Read [references/release-playbook.md](references/release-playbook.md) for
    the normal release path.
  - Read [references/failure-recovery.md](references/failure-recovery.md) when
    a release command fails or a target tag/release already exists.
  - Read [references/host-bridge-change-detection.md](references/host-bridge-change-detection.md)
    when the gate reports Host Bridge changes.

## Gate Discipline

1. Start plugin release tasks by running the gate. For standalone Content Package
   releases, use the Content Package rules below and Stage 4 of the playbook.
2. Execute only the next stage allowed by the gate and the user.
3. After any state-changing action, rerun the gate.
4. Stop when the gate reports blockers that require user authorization.
5. Never rerun `npm run release -- vX.Y.Z` until tag, release, version, and
   remote state have been audited.

Minimal gate command:

```powershell
npm exec -- tsx scripts/release-coordinator-gate.ts --target vX.Y.Z
```

Pass evidence only after the command really passed in this session or the user
explicitly accepted earlier evidence:

```powershell
npm exec -- tsx scripts/release-coordinator-gate.ts --target vX.Y.Z --test-node-full-passed --lint-check-passed --content-package-release-verified
```

## Valid Next Actions

| `next_action`              | Meaning                                                                                      | Agent responsibility                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `resolve_blockers`         | The working tree, branch, version, or remote state blocks release.                           | Report blockers and ask for the smallest required decision.                                                                        |
| `run_host_bridge_pipeline` | Host Bridge surfaces or CLI/package/profile paths changed.                                   | Use `$host-bridge-release-pipeline`. Pass `--host-bridge-done` only after the same `releaseSetId` has a verified complete receipt. |
| `publish_content_package`  | Content package or feed-adjacent files changed and release verification evidence is missing. | Follow the content package stage in the playbook, then rerun with verification flags.                                              |
| `run_local_gates`          | Required local validation evidence is missing.                                               | Run `npm test` and `npm run lint:check`. Rerun with evidence flags only when they pass.                                           |
| `sync_main_remotes`        | `HEAD` is not confirmed on GitHub `main`.                                                    | Ask before pushing; push `main` to `origin` after confirmation.                                                                    |
| `recover_release_state`    | The target tag or release already exists, or remote release state is inconsistent.           | Read the recovery reference and request explicit approval before any destructive correction.                                       |
| `ready_to_release`         | All local pre-release blockers are clear.                                                    | Confirm publication and execute the gate's suggested commands. For a version already committed on `main`, tag that commit.       |
| `audit_complete`           | No target release version was provided.                                                      | Report the audit result and ask for the intended target version if release should proceed.                                         |

## Required Local Gates

Before `ready_to_release`, require:

- `npm test`
- `npm run lint:check`
- `npm run check:builtin-skill-contracts` so builtin Skill packages and the
  renderer-owned graph templates are byte-identical to their sources, with
  runner and schema preconditions validated
- content package release verification when the gate reports content package
  candidate changes
- a `host-bridge.release-receipt.v2` with `status: complete` for the prepared
  `releaseSetId` when the gate reports Host Bridge candidate changes

CI `test:gate:release` and the local gates supply separate evidence.

## Pi Acceptance

For v0.10.0 and later, follow the scope preflight in
`docs/dev/pi-runtime-acceptance.md`. Capacity exploration and final performance
measurements are independent studies. Run them only on explicit request. Run
`npm run --silent check:pi-runtime-acceptance -- --plan --xpi <candidate>`.
When using the latest fully tested published baseline, supply the same
`--pi-baseline <directory>` to preflight, aggregation and the release gate.
Inspect the scope and item reasons. Resolve unexpected full fallback before
starting long probes. Collect current evidence for each candidate item and
retain failed attempts. Reuse passing domains for the same clean candidate and
host. Rerun only failed or outstanding cases against the complete domain inventory
and include their outcomes via `--evidence`. A filtered exit code alone cannot
certify coverage. Give the gate `--pi-acceptance <summary.json>` and
`--pi-xpi <candidate>` for independent verification. Keep all local gates.
Supply `--pi-exceptions <decision.json>` only for explicitly approved missing
manual or catalog observations bound to this candidate. Preserve the original
report and disclose accepted gaps. Such a report cannot be a full baseline.

## Content Package Version Lines

- `content-package.version.json` is the version source: stable/beta use `version`
  (SemVer), dev uses independent `dev_version` (`X.Y.Z-dev.N`). Development
  iteration changes only N; formal bumps leave the dev version unchanged.
- Use `npm run release:content-package -- patch --channel dev` for a dev
  iteration. Set a new dev base with an explicit `X.Y.Z-dev.N` target. Formal
  bumps use the default channel or `--channel stable|beta`.
- `--channel` selects a version bump only. Dispatch requires `--channels`:
  main may publish stable/beta, dev may publish dev. A dev-prefixed feature
  branch may check dev freshness but cannot publish directly.
- Verify only the published scope with `npm run check:content-package-release -- --channels <channels>`.
  Build preflight uses `--current-branch` after content
  generation: main checks stable/beta and dev-prefixed branches check dev.
  Stale content or missing evidence blocks build; build authorization does not
  grant commit, push or publication authority.
- Before real Zotero testing, install/update the matching channel's published
  content. Publication freshness alone does not prove the test profile has it.
- Check the distribution step for each enabled mirror and selected channel.
  Report partial success separately from GitHub publication. For activation,
  failures and retries read `docs/dev/content-package-mirrors.md`. Never run
  the separate Gitee command as a distribution retry.

## Commands That Require User Confirmation

Ask before running any command that pushes, creates a release, deletes a tag,
deletes a release, reverts a version bump, or reruns a failed release target:

- `git push origin main`
- `npm run release -- vX.Y.Z`
- `git tag -a vX.Y.Z -m "Release vX.Y.Z"` and `git push origin refs/tags/vX.Y.Z`
- `npm run sync:gitee-release -- --plugin-version vX.Y.Z --content-version X.Y.Z`
- `git tag -d vX.Y.Z`
- `git push origin :refs/tags/vX.Y.Z`
- `gh release delete vX.Y.Z`
- any command that changes `package.json`, `package-lock.json`, or
  `content-package.version.json`

## Responsibilities

### Must Be Done By LLM

- Interpret whether the requested release scope needs a plugin release, content
  package release, SkillRunner runtime feed update, Host Bridge release, or a
  combination.
- Explain blockers, recovery paths, and risk to the user.
- Decide whether content changes are semantically release-worthy.
- Request confirmation before state-changing release operations.
- Treat GitHub releases, GitHub tags, GitHub `main`, and the GitHub content feed
  as the publication source of truth.
- After canonical publication succeeds, report the optional manual Gitee
  command. Do not run or watch it unless the user separately and explicitly
  requests that command in the current task.
- When separately requested, use `npm run sync:gitee-release`. It reads
  `GITEE_TOKEN` from the repository `.env`, copies the selected plugin and
  content package releases from GitHub, syncs the existing Gitee refs/feed, and
  blocks until verification succeeds or the command fails.

### Must Be Done By Scripts

- Collect branch, dirty tree, changed paths, remote sync, target tag, and release
  state.
- Produce structured blockers and the next action.
- Keep release audit output stable and machine-readable.

### Forbidden

- Do not copy Host Bridge pipeline steps into this skill; invoke
  `$host-bridge-release-pipeline`.
- Do not delete tags, releases, or version commits without explicit user
  approval.
- Do not mark evidence flags passed unless the command passed or the user
  explicitly supplied that evidence.
- Do not use a temporary script to decide semantic release scope.
- Verify GitHub independently of mirror availability. A content distribution
  is complete only after all enabled public subscriptions have been read back.
- Do not rebuild packages or plugin assets for Gitee; copy immutable GitHub
  release assets.

## Completion Report

When finished, report:

- target plugin version and content package version
- whether SkillRunner runtime feed was checked or updated
- whether Host Bridge publication was required, its `releaseSetId`, and its
  release receipt status
- local validation commands and results
- GitHub main and tag status
- release command result
- optional Gitee synchronization status (`not requested`, `pending manual
command`, or the separately requested command result)
- post-release verification result
- remaining risks or manual follow-up
