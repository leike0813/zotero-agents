# Tasks

## 1. Runtime and owner execution

- [x] 1.1 Fail closed on canonical callback errors and settle once; verify runtime failure regressions.
- [x] 1.2 Enforce retry invocation limits and shared safe failure classification; verify retry/quota/auth regressions.
- [x] 1.3 Admit cancellable permission effects with remaining budget and physical holds; verify both owner lifecycle seams.
- [x] 1.4 Share canonical turn recording and retain incomplete-visible output; verify reload/context behavior and document invariants.

## 2. Gateway authorization

- [x] 2.1 Bind hidden MCP and effective deadline identities through production composition; verify stale approvals cannot execute.
- [x] 2.2 Replace URL-scoped Web approvals with per-call trusted authorization; verify duplicate URL and changed-origin behavior.

## 3. Persistence and configuration

- [x] 3.1 Correct byte-bounded tail selection; verify UTF-8 bounds, newest entries and forward cursors.
- [x] 3.2 Reuse transaction-owned inspection, batch related facts and incrementally update indexes; verify recovery/idempotency and compare synthetic 1k/10k histories.
- [x] 3.3 Derive supported reasoning options and validate Skill Run selection; verify owner/UI behavior and fix brittle usage-row test.

## 4. Integration acceptance

- [x] 4.1 Run combined Pi/assistant/workflow regressions, type/lint/format/browser build checks and inspect final diff.
- [x] 4.2 Attempt existing Linux Zotero targeted development checks and record results or precise prerequisite blockers without completing C20.
- [x] 4.3 Deliver audit/verification report and update relevant ADR/AGENTS invariants; validate OpenSpec artifacts.
