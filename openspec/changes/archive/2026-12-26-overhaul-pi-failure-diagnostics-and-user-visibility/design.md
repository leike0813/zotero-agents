# Design

## Safe evidence boundary

`PiFailureEvidence` in `src/shared/piFailureContract.ts` is the single allowlist for structured failure context. Alongside the existing stage, exception type, HTTP status, capability and invocation fields it carries optional `cause`, `parameter`, `providerErrorCode`, `providerErrorType`, `requestId` and `toolName`. `cause` is a closed union of user-actionable causes. `parameter` and the provider error fields accept only known bounded shapes, `requestId` accepts only the provider's identifier shape, and `toolName` accepts only a bounded tool identifier.

`safePiFailureEvidence` runs at first capture and again at every projection boundary. Unknown or malformed values are dropped rather than copied. Provider response bodies, headers, native exception messages, prompts, tool payloads, absolute paths, tokens and other free-form provider detail never enter the evidence object, canonical transcript, Dashboard projection or audit.

## Physical retry isolation

Each physical model attempt owns its invocation identity and evidence. Starting a physical retry clears the previous attempt's evidence, request metadata and provider status before the next request, while the preceding invocation settles with its own invocation evidence. A retried failure is not promoted into the turn or owner failure unless it is the final failure.

When a turn fails, the owning module commits one `failure_observed` core for the final observed failure before the terminal fact and projects one `failureId`. Terminal, owner, transcript and Dashboard projections reference that identity. Repeated settlement of the same failure reuses it; a later genuinely distinct failure receives a new identity. A successful retry after an earlier failed attempt publishes no final failure or `failureId`.

## One localized presentation contract

`src/modules/piFailurePresentation.ts` owns user-facing failure explanation for every surface. `presentPiFailure(code, evidence?, legacyHttp?)` returns localized `{ title, reason, suggestion, technicalDetails, summary }`.

- `title` names the failure category.
- `reason` states the user-facing cause, optionally adding safe stage, parameter, HTTP status or tool context.
- `suggestion` gives the next recovery step.
- `technicalDetails` owns the project failure code, HTTP status, provider error type and code, request ID and invocation identity.
- `summary` combines `reason` and `suggestion`. It never contains the project failure code, provider error code or type, request ID, invocation ID or legacy raw text.

`piFailureSummary(code, legacyHttp?, evidence?)` returns the same `summary` and keeps the previous two-argument call shape working. Historical `httpFailure` values can contribute only a safe `HTTP 4xx/5xx` status prefix. Unrecognized or free-form legacy text is never echoed and missing evidence is not inferred from prose. Unknown failure codes render a localized unrecognized explanation with an inspect suggestion.

All 11 locale bundles use the `pi-failure-*` Fluent namespace for the new copy. A missing locale entry falls back to the English copy through the existing locale helper; surfaces never render a raw Fluent key.

## Surface consistency

Conversation owner state, Skill Run display projection, transcript turn-terminal status, Dashboard Built-in Agent rows/details/timeline and diagnostic copy all consume this presentation. Owner models carry the safe evidence and final `failureId` from the canonical failure core instead of re-classifying codes. The transcript maps a failed turn terminal to the same localized explanation while retaining technical details in details or Dashboard views.

Old transcript and owner records without evidence, `failureId` or the new cause fields remain readable without migration. They use code and bounded legacy HTTP status fallback. A missing identity is not invented, and an unknown legacy code is reported as unrecognized.

## Tool failure and writeback independence

A tool failure is its own canonical observation with its own `failureId`. If a later tool call succeeds and the turn seals a valid result, the earlier error stays visible in history without failing the run. Only the failure of the final provider outcome determines provider status.

Workflow writeback is an apply receipt owned by the Workflow layer. A failed writeback is rendered with the localized writeback explanation and its own receipt evidence. It never rewrites the provider outcome or its `failureId`, and a provider failure is never presented as successful or failed writeback. Dashboard and Skill Run details display the provider outcome and writeback state as independent axes.

## DOM and projection isolation

Failure data stays inside existing owner and transcript projections. No new managed chrome region is added. Conversation and Skill Run failure banners, reply state, details and transcript status update only their owning regions; failure updates never rebuild toolbar, banner outside the changed message, plan, hint, context drawer, permission drawer or the transcript virtual list.

Dashboard operations keep their bounded query, pagination and existing detail/export/stop actions. Failure data is read from the bounded transcript index and only the changed rows or detail region update; filters, scroll state and unrelated Dashboard surfaces keep their DOM identity. Technical details are expanded in the existing detail surface instead of entering bulk row summaries.

## Verification and compatibility

Normal-mode acceptance covers representative provider causes with safe evidence, legacy records without evidence, tool failure followed by successful recovery, provider success with writeback failure, and failure updates that must preserve DOM identity. The same scenarios are required on Zotero 7 (Gecko 115) and Zotero 9/10 (Gecko 140) in normal mode, without Diagnostic Mode and without Node-only APIs. Tasks stay unchecked until each check has a recorded actual result; missing or unrun checks remain visibly incomplete.

## Risks

- Provider error vocabularies differ. Unknown values are intentionally dropped, producing a safe generic explanation rather than a guessed cause.
- Historical records cannot regain evidence they never stored. Only the bounded HTTP status prefix is recoverable from legacy text.
- Real-host checks on all three Zotero majors require matching installed hosts; unavailable hosts remain explicit acceptance gaps instead of being inferred from Node tests.
