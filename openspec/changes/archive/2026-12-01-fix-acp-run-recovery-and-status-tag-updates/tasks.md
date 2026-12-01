# Tasks

## 1. Pi transport and output capture

- [x] 1.1 Mark Pi sessions from the handshake and from `session_info_update` metadata, and flag the standalone retry notices as progress while still forwarding them to transcript listeners. Verify through `tests/acp/100-acp-client-connection.test.ts`.
- [x] 1.2 Exclude flagged retry notifications from assistant output capture and keep mixed turns and structured backend errors on their existing paths. Verify retry-only and mixed turns in `tests/skillrunner/107-acp-skillrunner-compatible-runner.test.ts`.

## 2. Recovery and explicit Connect

- [x] 2.1 Route an empty Pi `end_turn` through eligible result-file recovery before classifying `acp-prompt-no-output`. Verify retry-only, mixed, and structured-error turns in `tests/skillrunner/107-acp-skillrunner-compatible-runner.test.ts`.
- [x] 2.2 Keep an incomplete automatic Pi round `failed_retriable` with its connection retained inside the existing hard timeout and expose the workspace result check. Verify retained and detached recovery cases in the SkillRunner runner test.
- [x] 2.3 Check the request-owned workspace root on Connect and adopt only a result at or after run creation with a valid schema. Verify late adoption, nested and older file rejection, cancellation before apply, terminal runs, and duplicate Connect in `tests/acp/100-acp-client-connection.test.ts`.
- [x] 2.4 Reuse the serialized recovery apply and sequence continuation for adopted results. Verify the continuation path in `tests/acp/100-acp-client-connection.test.ts`.
- [x] 2.5 Withhold composer prompt submission while the retained connection is awaiting result adoption and keep Connect available. Verify workspace region identity and composer state in `tests/acp/97-acp-ui-smoke.test.ts`.
- [x] 2.6 Update `docs/components/acp-skillrunner-parity.md` with retry notice handling, root result selection, and Connect adoption behavior.

## 3. Custom status tags

- [x] 3.1 Limit `item.updateTags` reservation to the five builtin status tags through the builtin policy predicate. Verify custom add and remove, builtin rejection, and unchanged item state in `tests/zotero-host/102-zotero-host-broker-capability-api.test.ts`.

## 4. Integration verification

- [x] 4.1 Run the ACP, SkillRunner, literature package, tag package, and Zotero Host Node shards with `npm run test:node`.
- [x] 4.2 Run an isolated Windows Zotero 10.0.8 acceptance build with dev content `0.8.10-dev.33`: foundation, `SL-01`, and offline `WF-01` including seven literature-analysis sequences and Tag Regulator passed.
- [x] 4.3 Run `tsc --noEmit` for the root, sidebar, dashboard, and synthesis configs, `prettier --check` on the touched files, and `git diff --check` with no reported issues.
- [x] 4.4 Run `openspec validate fix-acp-run-recovery-and-status-tag-updates`.

## Workflow follow-up

- Archive the change after review. Archiving syncs the deltas into `openspec/specs/`.
