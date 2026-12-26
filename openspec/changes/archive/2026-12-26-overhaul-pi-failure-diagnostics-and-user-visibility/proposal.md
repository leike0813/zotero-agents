# Overhaul Pi failure diagnostics and user visibility

## Why

Built-in Pi failures reach Conversation, Skill Run, transcript and Dashboard with raw project codes or terse generic text. Safe structured causes captured at the failure boundary are either dropped or not projected consistently. Physical retries can blur which attempt produced the final failure, and Workflow writeback failures can be mistaken for model or tool failures. Users need a plain-language reason and next step in normal mode, with technical identifiers available only when they inspect details.

## What Changes

- Extend `PiFailureEvidence` with allowlisted optional fields (`cause`, `parameter`, `providerErrorCode`, `providerErrorType`, `requestId`, `toolName`) and sanitize them at capture, canonical write, projection and presentation boundaries.
- Add one localized presentation contract, `presentPiFailure(code, evidence?, legacyHttp?)`, and retain `piFailureSummary(code, legacyHttp?, evidence?)` compatibility. Primary summaries explain the user-facing reason and suggestion without technical codes; technical identifiers stay in a separate details list.
- Keep each physical retry attempt isolated by invocation identity and evidence. Only the final observed failure commits a canonical `failureId`; a successful retry publishes no final failure.
- Show the same localized failure explanation in Conversation, Skill Run, transcript status, Dashboard Built-in Agent views and copy surfaces while preserving unrelated region DOM identity.
- Keep tool failures and Workflow writeback receipts independent from each other and from the provider outcome.
- Preserve historical failures without migration or fabricated evidence or identities.
- Accept the normal-mode behavior on Zotero 7, 9 and 10, not only in Diagnostic Mode.

## Impact

Affects Pi failure contracts, provider/runtime capture, owner projections, transcript status, Dashboard operations, Assistant Workspace failure presentation, localization and user documentation. No new network or telemetry path, no provider payload persistence, no automatic recovery, and no change to Workflow writeback or Zotero persistence semantics.
