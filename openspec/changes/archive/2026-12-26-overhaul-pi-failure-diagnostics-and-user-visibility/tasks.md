## 1. Contract and presentation

- [x] 1.1 Add public-contract tests for `safePiFailureEvidence`, `presentPiFailure` and `piFailureSummary` covering the new optional evidence fields, result shape, localization and `summary` excluding technical codes.
- [x] 1.2 Add sanitization cases for provider bodies, headers, tokens, paths and echoed input in `cause`, `parameter`, `providerErrorCode`, `providerErrorType`, `requestId` and `toolName`.
- [x] 1.3 Add legacy compatibility tests for records with only `failure` and `httpFailure`, missing evidence and unknown codes; verify raw legacy text is never echoed.

## 2. Runtime and owner settlement

- [x] 2.1 Capture allowlisted evidence for provider causes, HTTP status, request identifiers, unsupported parameters and tool failures through the shared sanitizer.
- [x] 2.2 Isolate physical retry attempts so prior evidence and identifiers do not leak into the next attempt or final presentation; commit one canonical `failureId` only for the final failure and none for a successful retry.
- [x] 2.3 Project safe evidence and `failureId` through Conversation and Skill Run models and terminal facts without re-classifying codes or fabricating historical identities.

## 3. Tool and writeback independence

- [x] 3.1 Verify a recovered tool failure remains in history without failing a later valid provider result or creating a terminal failure.
- [x] 3.2 Verify provider failure and Workflow writeback failure render independently and never overwrite each other's status, receipt or `failureId`.

## 4. Workspace, transcript and Dashboard

- [x] 4.1 Render localized title, reason, suggestion and separately accessible technical details consistently in Conversation, Skill Run, transcript status, Dashboard rows/details/timeline and diagnostic copy.
- [x] 4.2 Add DOM identity tests proving failure and transcript-status updates preserve unrelated chrome regions, transcript virtual pages and Dashboard filters, scroll and unrelated surfaces.
- [x] 4.3 Update the required locale bundles with `pi-failure-*` entries and verify key order and parity for every changed locale file.

## 5. Documentation and acceptance

- [x] 5.1 Document normal-mode failure explanation, technical-detail boundaries and recovery guidance in `AGENTS.md`, ADR-0003 and user help sources.
- [x] 5.2 Run targeted contract, presentation, runtime, Skill Run, Dashboard and DOM-identity tests plus type and specification validation. Record exact commands and results.
- [x] 5.3 Run Zotero 7, 9 and 10 normal-mode acceptance for representative, legacy, recovered-tool and writeback-failure scenarios; record candidate identity, host versions and any unrun checks without marking them complete.

## Windows host verification, 2026-12-26

The test runner built the working tree on `dev` at base `8a840868ef8d3ff3ea7fa8674e427ad399e5d966` with the local sidecar. Each run used an isolated profile and the deterministic local provider. No live credentials or user library were required.

| Host | System E2E manifest ID | E2E | Core |
| --- | --- | --- | --- |
| 7.0.32 | `53d0364a-1baa-4a61-92ea-a6e5ea3c94fe` | 3/3 | 2/2 |
| 9.0.6 | `fbdf167e-a4b0-42e0-9489-e2d839c72a21` | 3/3 | 2/2 |
| 10.0.2 | `22c026ad-56c4-4625-9ddf-db26544d23b4` | 3/3 | 2/2 |

Set `ZOTERO_PLUGIN_ZOTERO_BIN_PATH` to the corresponding executable and `ZOTERO_TEST_ZOTERO_VERSION` to the major version. Run each host serially.

- `ZOTERO_TEST_GREP='System E2E runner foundation|PI-01|PI-03' npm run test:zotero:e2e` verified host initialization, a conversation with a rejected parameter followed by successful recovery, safe persisted evidence and the auto Skill workflow. The first 10.0.2 run exposed missing conversation evidence. The table records the successful rerun.
- `ZOTERO_TEST_GREP='seals one provider outcome' npm run test:zotero:core` exercised a recovered tool error, both writeback outcomes, reopening without replay, and a synthetic legacy HTTP summary in Gecko. Legacy transcript restoration was exercised in Node fixtures. The writeback error is an injected receipt.
- Host runs used test builds during development. DOM identity and copy actions were checked by automated component tests. Live provider accounts, manual visual checks, a full repository gate and an installed production XPI were outside these runs.

## Final verification

- `node_modules/.bin/tsx.cmd node_modules/mocha/bin/mocha --require tests/setup/zotero-mock.ts --timeout 20000 --exit "tests/runtime/*-pi-*.test.ts" "tests/assistant/*-pi-*.test.ts" "tests/assistant/192-assistant-workspace-chrome-components.test.ts" "tests/dashboard/249-dashboard-integration.test.ts" "tests/assistant/190-assistant-workspace-wire-drift.test.ts" --reporter dot` passed all 967 tests.
- Prettier and ESLint passed for the affected source and test files. `git diff --check`, `npm run check:localization-governance` and `openspec validate overhaul-pi-failure-diagnostics-and-user-visibility --strict` passed. All 11 locales supplied the same 83 diagnostic keys.
- `npm run build` passed, including the main, sidebar, dashboard and synthesis TypeScript checks. `npm run check:help-docs` verified 504 documents and 53 assets. `npm run check:synthesis-sidecar-runtime-xpi -- --xpi=.scaffold/build/zotero-agents.xpi` verified all seven targets.
- Working-tree XPI SHA-256 `9964fefe780f9345e0a73fdfe32c5e02cb94c9fab791517029eba688ffcfc47c`.
