# Literature Artifact Migration

`src/modules/literatureArtifactMigration.ts` owns the explicit migration
lifecycle for legacy Literature References and Citation payloads, while
`src/modules/literatureArtifactMigration/converter.ts` owns their pure one-way
conversion. The Dashboard owns the user-facing operation; the normal Broker
reader, Workflow Host, Bundle, Synthesis, and ordinary import paths remain
canonical-only.

## Ownership and boundary

The migration is registered with the static identity
`literature-artifacts` and definition version `7`. This metadata lives in
`literatureArtifactMigration/definition.ts`; the service re-exports them for
runtime callers. Build/test configuration can read this metadata without
importing the migration runtime graph.

Its public runtime surface is the service returned by
`createLiteratureArtifactMigrationService()`:

| Operation | Effect |
| --- | --- |
| `scan` | Reads one library, reports bounded item/candidate progress, and creates a process-local preview plus durable bounded history. |
| `apply` | Accepts only the issued scan operation and candidate IDs, re-reads each set, and applies independent sets. |
| `stop` | Stops claiming later sets while allowing the current set to settle. |
| `continue` | Starts a fresh scan for retryable receipts after explicit user action. |
| `listHistory*` / `listReceipts*` | Returns bounded typed views and opaque cursors. |

The Dashboard action payload contains runtime-issued operation, run, and
candidate references. It never carries a Source Reference, Citation payload,
HTML, file path, native Zotero ID, or migration plan. Workflow Host, Host
Bridge, MCP, Pi, and CLI do not expose a migration command.

The Dashboard `MigrationsRegion` is an observation and command projection. It
keeps the entry visible when the runtime is unavailable or the scan is empty,
and its region signature contains only bounded view facts. Selecting the tab,
opening history, or deep-linking to a run does not scan or write. Scan/apply
are dispatched only from the explicit local actions.

This migration is scoped to the Zotero personal library. Before a preview or
run exists, the Dashboard projection supplies `Zotero.Libraries.userLibraryID`;
the region does not own a separate library selector or infer a library from UI
selection.

## Startup onboarding

After plugin and main-window startup completes, the onboarding coordinator
performs a read-only scan of the personal library when the current plugin
version, migration definition version, and personal library ID do not match the
last successful check. The marker is written only after the scan and any
candidate reminder complete. A failed or interrupted scan stays retryable on
the next startup. Startup never applies a candidate or changes library data.

An existing scan, apply, or review preview keeps ownership until it settles;
onboarding waits for the migration service change notification before trying
again. Scan and conversion progress are shown in a startup toast, with an
indeterminate indicator while the total is unknown. When candidates are found,
the current release announcement can show the reminder inline and link to the
issued preview in Dashboard → Migrations. Closing the announcement postpones
the review. If the announcement has already closed or has no migration section,
the existing reminder offers Open migration and Later. Both entry points reuse
the workspace tab. An empty scan completes without a candidate reminder.

The release announcement has a separate profile preference keyed by announcement
ID. To publish new copy, update `releaseAnnouncementContent.ts` and the
corresponding Fluent messages in every bundled `addon.ftl`. Reuse the ID for
builds that share an announcement. The first available main window shows the
announcement after startup and records its ID once the body is visible. Debug
builds show it once per startup and leave the ordinary display history intact.

The Dashboard filters the complete process-local plan by search,
classification, reason, and disposition before returning 25 candidates per
page. Ready sets start included. Review and blocked sets expose bounded issue
choices in successive problem steps after an overview. Group choices apply
across the complete plan, independently of the displayed search or page, to
matching issues that have not received an individual override; the drawer
identifies group and individual decisions separately. Individual choices take precedence over a
later group choice; resetting the individual choice restores the group policy.
Eligible, fully resolved sets are automatically included while explicit
individual exclusions persist. Failed or canceled staged decisions preserve
all previous choices and selections. Skip leaves the source unchanged.
The final review shows effective choices and the selected, pending, and skipped
parent-set counts across the scan. Each pending reason links to its strategy
step and opens the affected list with previous filters cleared. Recalculating
a strategy exposes any newly discovered blocking issue with its own options
while retaining earlier issue identities and choices. The user may exclude
individual sets and must confirm before applying the included ready sets.
The page shows scan, conversion, decision, and apply progress immediately.
During apply it counts migrated, failed, and other attention outcomes as
their receipts are persisted. The page locks filters, history selection,
paging, and candidate controls during active work while Stop remains
available. Its full-width toolbar
keeps commands, summary pills, search, and three filters on one row when wide,
moves search and filters to a second row below 1100 px, and uses a two-column
filter grid below 560 px. It renders no library selector and stays within the
personal library bound by the scan.

One fixed action bar sits directly below the numbered steps and above the
filters and scrolling content. The primary action is on the right from
overview through final review, with the previous-step action on the left
when available. Returning from final review restores the last problem group.
A scan without problem groups proceeds directly from overview to final review.
Apply opens the existing write confirmation. Shared choices show their
consequences and selected state and apply across the scan.

Document paging uses the same controls in problem review, final review, and
results. Enter or leaving the page input commits a page number. Paging resets
the document scroll position without changing choices or closing the selected
document's details. Empty filters retain problem choices and wizard navigation.
On narrow layouts, history can be collapsed and document details replace the
list while the action bar stays in view. Moving to another step or problem
group closes the detail. Titles and supporting text use bounded summaries
with expandable content; warnings about discarded or replaced data remain
visible.

Within document details, one issue's affected references can be expanded at a
time. `literature-migration-list-issue-items` carries the scan operation,
candidate, issue, and zero-based page to `listIssueItemsPage`. The service
validates their ownership and returns at most 25 formatted items from the
original conversion, with page and total counts. Choices do not change that
original review evidence. The host retains only the selected issue query;
the page accepts results belonging to the selected scan, candidate, issue, and
page. An expired preview or historical run without original review evidence
reports that details are unavailable rather than presenting the first 25 items
as a complete list. This read does not scan, mutate a choice, or write library
data, and retains the existing per-item text limits.

Migration history is a run-list/detail view rather than a flat operation log.
Selecting a run projects its status, timestamps, processed/remaining counts,
reason and bounded diagnostics, followed by paged set receipts with the
persisted parent title, classification, outcome, counts, reason codes, and
diagnostics. Terminal receipts render outcome badges instead of selection
checkboxes. Failed and attention-required runs offer Continue, which always
starts from a fresh scan. The selected run also shows its primary non-success
set inline, including the sanitized authority message, error code,
mutation/effect phases, recovery, operation and attempt IDs, and
affected/residual counts. This evidence is read directly from the durable
mutation authority and remains available when correlated runtime logs are
empty. The diagnostic export combines the same bounded facts with runtime
issue logs correlated by run ID. It omits raw payloads, titles, parent or
native refs, paths, and unsanitized exceptions.

## Migratable payload

The converter treats References and Citation payload blocks as the migratable
target. Known non-target managed payloads (digest, score, literature matching
metadata, conversation, custom markdown) are preserved on the target note and ignored by the migration. Any
unknown payload block not in the approved managed set still blocks the set
with `unsupported_input`.

## Converter

`convertLegacyArtifactSet()` and `convertLegacyArtifactSetAsync()` drive the
same pure conversion steps. The synchronous entry point serves ordinary
Import previews and review paths that need an immediate result; the async
entry point yields between bounded conversion steps so large library scans
and decisions leave time for UI work. Both produce the same classification,
choices, and diagnostics. Canonical input is handled by the normal importer
and must not pass through this converter.

The converter preserves the approved evidence order: a unique retained
non-positional identity, normalized DOI, normalized raw citation, and then
normalized title/year/authors. Normalization is limited to NFKC and whitespace,
DOI wrapper/case, author array or semicolon forms, and strict integer year
forms. Positional `ref_number`, fuzzy or model matching, punctuation removal,
year tolerance, and cross-parent lookup cannot establish identity.

References source presence is independent of entry count. A readable valid
empty References collection, including an empty canonical basis, remains a
present source; Citation mentions without a match stay unresolved for review.
Missing, malformed, unreadable, or partially discarded References still block
as before. Citation `summary` comes only from its summary field and defaults to
empty; `report_md` remains separate source content. The canonical 65,536
character summary limit remains in force. Validation receipts retain bounded,
deduplicated path/code and numeric limit/actual evidence without storing the
rejected payload, with blocking validation evidence kept ahead of repetitive
diagnostics.

Every converted reference has an opaque `sourceReferenceId`. Existing
canonical References are converter input and remain the identity source for a
Citation-only repair. Legacy Citation items may keep bibliographic facts under
`reference` and role fields under `metadata`; the converter normalizes those
nested facts before the same deterministic matcher runs. An explicit valid
canonical ID is retained; a legacy ID or positional number is never treated
as a canonical identity. Citation mentions preserve their evidence fields,
while function category and `role_in_context` remain separate. A recovered
Citation snapshot receives a new ID and `review_required` evidence. Missing,
ambiguous, contradictory, damaged, unsupported, or lossy input is represented
as unresolved/review or blocked with bounded diagnostics; dropped facts never
silently pass the apply gate.

The converter does not consume or rewrite source files. A recognized legacy
ordinary Import shows a bounded preview and requires explicit confirmation;
unknown or damaged input fails closed. Citation-only offline input is allowed
only when the target already has canonical References and deterministic
linkage can be retained. The private
`previewLegacyArtifactSetForImport()` editor-owner seam accepts standalone
file payloads and validated bundle note contents through the same converter;
it returns bounded preview facts while retaining canonical payloads in a
process-local result until confirmation.

The Literature Bundle importer applies the same private seam to recognized ZIP
inputs. It reads the bundle's raw note HTML and, when an anchor identifies a
legacy payload image, the original PNG bytes before materializing files. The
editor renders only item/count/reason facts; the conversion payload remains
private until the user confirms. Confirmation then sends one canonical paired
References/Citation import through `researchBundles.importPapers`, strips the
legacy markers from the transferred note body, and excludes only the consumed
legacy payload images. The ZIP and its source entries are never rewritten.
Canonical inline payloads and current v2 payload images stay on the normal
import path. Literature Product projections for custom, conversation, digest,
References, Citation, and score are decoded with the strict contract parsers
where applicable and supplied to the managed writer; duplicate embedded v2
facts are checked by the writer's semantic equality rules. These read-only
projection files are never used as legacy conversion evidence, and a
projection without matching note HTML or embedded-image source evidence is
rejected. A canceled,
unsupported, or damaged legacy candidate returns
`legacy_artifact_requires_migration` before any parent import.

## Library adapter and write order

`createLiteratureArtifactMigrationHostFromZoteroBroker()` is the production
adapter. It obtains regular parents and note summaries through the Broker's
bounded pages. Legacy note HTML and all payload blocks are read through the
private `readLegacyForMigration` control; canonical `getNoteDetail` is not a
legacy parser. The private read keeps the original visible HTML, payload facts,
source note refs, and read errors for the converter.

For each selected set the adapter performs this sequence:

1. Re-read the current legacy facts, permission, revision, and basis.
2. Return `changed_since_scan` without a write when the basis changed or the
   legacy representation disappeared.
3. Submit only the changed managed kinds to the trusted private
   `applyParentSet` seam. A Citation-only repair reuses the canonical References
   basis without rewriting its note. The Broker performs one parent-set admission, one
   Zotero transaction, one operation identity, and one durable mutation receipt.
   When a migration entry carries preserved visible HTML, the managed artifact
   builder validates that actual HTML with the canonical payload and skips the
   unused default render. This prevents HTML escaping in a generated Citation
   view from rejecting an otherwise bounded migration write.
4. Verify that the committed result contains managed canonical notes.
5. Pass the optional cleanup tail with the same private parent-set operation.
   After canonical verification, that operation removes legacy machine markup
   from non-target note HTML and Trashes only legacy payload attachments; the
   target note's visible HTML, images, and auxiliary content remain on the
   reused note. Cleanup failure keeps the canonical pair and settles the same
   authority receipt as `repair_required`.

The private migration reader accepts legacy payload sources up to 4 MiB during
scan, staging revalidation, canonical verification, and cleanup discovery.
Ordinary Broker payload and managed-detail reads retain the 1 MiB limit. A
recoverable Citation is normalized and its mention snippets are first limited
to 512 Unicode code points. The parent-set owner then lowers one uniform snippet
limit only when the exact canonical payload and embedded envelope still exceed
the managed-note bound. If the zero-snippet artifact cannot fit, the write fails
`resource_limited` before native mutation. Damaged or unreadable input can only
be skipped; it cannot be accepted into canonical state. Version 5 previews are
history-only and require a fresh version 8 scan.

Canonical verification must precede cleanup. If cleanup fails, canonical data
is retained and the set is `repair_required`; a failed cleanup never deletes or
overwrites the original representation. Ordinary notes and ordinary
`notes.updateContent` remain protected by the Broker.

Workflow input planning skips legacy or invalid artifacts and continues checking
other notes under the same parent. A Literature Analysis rerun can regenerate a
uniquely identified invalid artifact. It verifies a new canonical note before
moving the superseded note to Zotero Trash, with its attachments still linked.
The Dashboard migration history continues to describe the original attempts,
and a fresh scan evaluates the current library.

When a legacy note is reused, only its old attachment-backed v1 payload and the
new v2 payload may coexist until verification finishes. A superseded v2
attachment also stays available until the replacement is verified. The
writer verifies the exact replacement hash and excludes only identified source
attachments queued for cleanup from its migration-local detail read. Cleanup
moves those attachments to Trash, and normal payload reads exclude trashed
children. If verification fails, the writer attempts to restore the old note
content and remove the incomplete replacement. The retained source attachments
and bytes remain available for recovery.

Zotero may unload native attachment objects after a transaction commits.
The writer captures the attachment identities and the new attachment's active
version while those objects are readable. Post-commit receipt construction
uses the captured evidence and the retirement outcome. The native item for a
new attachment is retained only for failure compensation.

Parent-set verification is scoped to the requested managed-note kind. Citation
health may read the paired References note, but singleton discovery skips a
child whose visible managed markers consistently identify Score, Digest, or
another different known kind. Unknown, conflicting, and same-kind content is
still inspected and fails closed when invalid. An unrelated damaged artifact
therefore cannot turn an already committed References/Citation set into a
failed receipt.

Migration does not convert or rewrite Literature Score. Managed reads accept
bare `literature_score.v1` and `literature_score.v2` payloads and the exact
historical `{ version: 1, entry, format: "json", literature_score }` storage
envelope, normalizing the latter to its canonical inner artifact. Generic
wrappers remain invalid external inputs. Score versions and classification
are preserved rather than inferred or converted; References/Citation migration
leaves Score notes and attachments byte-identical.

Native attachment bytes are staged under short opaque temporary names before
the Zotero transaction. Operation and attempt identity belongs to durable
authority records, not staging paths; keeping it out of filenames avoids the
Windows path-length failure that otherwise prevents payload files from being
written before the transaction starts. Each staging reservation is retired
by the file identity captured during staging. Windows can return the native
directory with repeated separators even when the file path uses normalized
separators.

Mutation authority outcomes retain their side-effect meaning. `committed` and
`unchanged` become `applied`. Uncertain or residual effects confined to the
parent set are recorded as `repair_required`. Each set settles individually.
After persisting its outcome, migration attempts the next eligible parent even
if the prior set failed or needs repair. The run finishes
`completed_with_attention` when it has unresolved sets.

When a legacy payload file disappears before the parent-set transaction, the
attempt reports `not_found` in the read phase and preserves the legacy notes and
attachment records. A fresh scan also reports `not_found` in the candidate's
diagnostics. Cancellation, host shutdown, loss of library write access, or
failure to retain required receipts stops new writes. Earlier receipts remain
intact, and a fresh scan can find unattempted sets.

## Durable lifecycle

`pluginStateStore/literatureMigrationTables.ts` owns the private SQLite records,
while `pluginStateStore.ts` keeps their public composition seam:
`plugin_literature_artifact_migration_runs` and
`plugin_literature_artifact_migration_sets`. A run stores the migration ID,
definition version, library, state, counts, timestamps, and bounded
diagnostics. A set receipt stores its parent title, candidate refs, basis hash,
classification, outcome, counts, timestamps, bounded diagnostics, original
reason codes, final disposition, and the resolved choices with their reason
code, option kind, and `batch` or `individual` source. Full
payloads, hidden backup notes, and a permanent migrated flag are not stored.
Failure diagnostics retain stable reason codes plus the sanitized public
message, phase/recovery, operation and attempt IDs, and affected/residual
counts. Native exception text, paths, refs, titles, and raw payload details do
not enter durable history or the migration diagnostic bundle.

Only one scan, conversion, decision, or apply operation is active in a process.
A completed preview releases the active gate; an asynchronous issue decision
and apply each acquire it for their bounded work. Each set gets its own
operation ID.
After restart, nonterminal runs become `failed: interrupted` and an old
process-local preview returns `fresh_scan_required`. Continue creates a fresh
scan, walks all durable receipt pages, and reclassifies current facts. It does
not replay an old plan or queue a background worker.

Broker detail/resource budgets remain distinct from downstream adapters: the
Broker may return complete managed detail up to its approved 1 MiB domain
budget, including exact byte facts. A downstream ToolResult adapter may apply
its own 50 KiB gate when that adapter's contract requires it; the migration
module does not add a new unconditional ToolResult gate.

## Verification boundary

The focused Node migration and Dashboard tests are:

```text
tests/tooling/264-literature-artifact-migration.test.ts
tests/tooling/276-literature-migration-cooperative-converter.test.ts
tests/tooling/276-literature-migration-onboarding.test.ts
tests/tooling/277-literature-migration-receipt-schema.test.ts
tests/ui/264-literature-migration-region.test.ts
tests/ui/264-literature-migration-browser.test.ts
tests/dashboard/249-dashboard-integration.test.ts
```

They cover deterministic identity, snapshot recovery, citation-only gates,
file preview preservation, bounded receipts, single-flight, scan/apply stop,
fresh-scan restart, complete-plan filtering, issue resolution, the bounded
Dashboard projection and browser layout, and the bundle
HTML/legacy-PNG preview-confirmation path. The bundle regression is in
`tests/workflow-literature-workbench-package/47-workflow-literature-bundle.test.ts`.
The real Zotero References/Citation migration path is covered by
`tests/zotero/core/lite/275-managed-note-transaction.zotero.test.ts`, including
v1/v2 and dual-v2 replacement pairs, recoverable 1–4 MiB nested Citation
payloads against retained canonical References, exact Citation envelope
compaction, a bounded preserved Citation view whose unused default
rendering would exceed the write limit, and a newly created payload attachment
becoming unreadable after transaction commit. The Broker regression separately
models an attachment becoming unreadable immediately after erase in
`tests/zotero-host/102-zotero-host-broker-capability-api.test.ts`. Upstream
renderer pins and sidecar build identity remain separate completion gates.

`tests/zotero/e2e/full/304-literature-migration.zotero.test.ts` uses the full
System E2E runner to scan a private copied library or the sanitized committed
fixture, review problem groups, apply eligible sets, check every durable
receipt, and verify representative stored canonical artifacts through Broker
readiness. It observes the final results page and Suite Health Gate. Canonical
readability, rather than increasing the note count, proves the write because
migration can reuse existing note identities. Private acceptance stages the
Zotero database and storage with fresh plugin state and retains only aggregate
counts and phase timings.
