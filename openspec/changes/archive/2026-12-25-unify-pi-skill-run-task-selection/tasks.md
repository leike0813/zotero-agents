## 1. Implementation
- [x] 1.1 Select every admitted owner and share one selection application with `select`
- [x] 1.2 Repair an unresolvable selection to the most recently updated remaining owner
- [x] 1.3 Read the repaired selection from the surface owner and navigation reads
- [x] 1.4 Drop the per-request focus de-duplication in the sidebar facade
## 2. Acceptance
- [x] 2.1 Cover admission selection, interactive-only focus and selection fallback with failing-first tests
- [x] 2.2 Run the Pi Skill Run, Workspace publication and Workspace layout suites plus type checking
- [x] 2.3 Confirm the panel behaviour in an installed Zotero session

Node suites `tests/runtime/270-pi-skill-run-integration.test.ts`, `tests/assistant/*.test.ts`, `tests/acp/184-assistant-workspace-publication-data-plane.test.ts`, `tests/skillrunner/94-skillrunner-sidebar-entrypoints.test.ts`, `tests/runtime/278-pi-owner-lifecycle-integration.test.ts` and `tests/ui/309-assistant-workspace-layout.test.ts` pass, and `tsc --noEmit` is clean.

The full `npm run test:node` run passed 20 shards and failed 8. The two failures inside the touched area reproduce on the pre-change baseline: `tests/runtime/97-runtime-diagnostics-release-elision.test.ts` fails identically, and the permission-continuation case in `tests/runtime/270-pi-skill-run-integration.test.ts` fails 2 of 5 runs both with and without this change. The remaining six shards fail in untouched modules.

On 2026-12-25 a directed core probe on Windows Zotero 10.0.2 used the 288 fixture, an isolated profile, a temporary add-on and a deterministic provider. It confirmed Auto selection with the sidebar closed, one interactive focus on the exact owner in the Pi Skill Runs tab, fallback after archiving that owner and empty selection after archiving the last owner.
