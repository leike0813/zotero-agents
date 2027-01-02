# Zotero Host Capability Broker SSOT

This document is the human-facing SSOT for how Zotero host capabilities are exposed inside Zotero Agents. It defines the relationship between native Zotero APIs, the canonical broker, workflow projection, Host Bridge, MCP, and private native mutation primitives.

## Library views in Zotero 11

Selection reads capture the invoking window and its selected library view before waiting for the host. A closed view fails the read. Paging still verifies the selection basis. Navigation uses the target window’s active library tab, including its last active library when a reader is selected. It rechecks the window and view across asynchronous tree operations. A missing or replaced view returns `unavailable` without opening another tab or using a different window. Legacy hosts use their single library tab.

## Core Model

The stable layering is:

1. Zotero native APIs are the raw host runtime.
2. `ZoteroHostCapabilityBroker` is the canonical, process-local owner of portable host capability semantics.
3. `WorkflowHostApi` v12 is the closed workflow surface. It explicitly projects selected broker members and adds trusted local workflow services.
4. Host Bridge v2 is the remote locality, exposure, permission, and file-handle adapter over the canonical broker.
5. MCP is an exact public projection of the Host Bridge registry and reuses its handlers.
6. Broker-private native mutation primitives perform the admitted Zotero effects; Workflow supplies trusted local resources through its adapter.

The architecture has one fact source and deliberately separate public surfaces. Adding a broker member does not implicitly expose it to workflows, Host Bridge, or MCP.

Pi's `zoteroNativeToolCatalog.ts` is another explicit local projection. With
trusted mutation identity and evidence callbacks it exposes sixteen reads and
twenty-three business writes; with a trusted navigation target it adds seven
foreground-only navigation tools. The sixteenth read is bounded lexical item
search, returning the canonical search result envelope with opaque paging and no
source path. When an optional lazy Synthesis client resolver is supplied the
catalog also exposes Synthesis evidence search and Topic search reads, for
eighteen reads. All three search tools reuse the canonical protocol schema
localizer shared with MCP. The Saved Search read returns portable refs and
display names with default 25 and maximum 100.
Eleven default writes cover item creation,
metadata, tags and relations; ordinary note creation/content; collection
creation, metadata and membership; and attachment metadata. Twelve enhanced
writes cover item type, attachment import/replacement/move, Trash/restore,
custom/conversation notes and Digest/References/Citation Analysis/Score.
Enhanced is an additional Gateway authorization key, using the same
`zotero-mutation` effect and canonical execution owner.

Each business schema removes caller operation identity and accepts `dryRun`.
Dry runs prepare the real domain plan without writes; ordinary calls prepare
before approval and revalidate before execution. Logical lists and expanded
writes share a limit of 100. Nested artifact payloads keep their own canonical
bounds. Ordinary note content excludes embedded images. Stored-file inputs
use regular owner Workspace paths; managed authoring accepts semantic fields
without storage schema or computed basis wrappers. Custom/conversation note
targets explicitly select parent creation or existing-note replacement.

The Gateway settles every call's domain preflight before batch effects. A
prepared call supplies bounded public admission facts and a domain digest,
plus private execute/dispose closures. Waiting releases staged resources;
continuation prepares again, and changed facts require a replacement approval
with the original source turn and call. Operation identity, generated reference
IDs and complete domain receipts are durable canonical transcript facts.
Gateway evidence references the domain receipt; model results contain bounded
semantic outcomes and recovery facts. Unknown effects stop automatic replay.

`src/workflows/workflowHostContract.ts` owns the Workflow Host Contract
Identity: the current version, declared top-level capability identities,
diagnostic availability probes, version resolution, and contract-variant
conformance. Capability summaries observe a selected projection; they do not
define its identity. Package compatibility ranges and hook execution modes are
separate policies owned by their respective adapters.

## Current Facts

Canonical mutations cover item metadata/type/tag/related changes, collections and membership, notes, attachments, status tags, Trash state and single-paper ingest. Request/result mappings are closed; Workflow, Bridge and MCP select explicit members from this contract.

`WorkflowHostApi` explicitly projects a subset of the broker for workflow packages:

- `context`: small current Zotero view and exact selected-item pages as DTOs; selection preserves order and child refs, defaults to 25 and permits at most 100 entries per page. The opaque cursor binds the ordered selection ref digest and after-index; a changed basis fails with `conflict.details.reason = basis_mismatch`. Selection has no TTL, persistence, aggregate snapshot cap, promotion or deduplication.
- `library`: scoped lexical and vector item search, deterministic list/traversal, item
  detail, notes, and attachments as DTOs
- `metadata`: controlled read-only metadata translation facade as DTOs
- `mutations`: preview/execute command API and durable getOperation observation

It projects bounded library reads, canonical mutations, notes, attachments,
status tags, and the other members declared by the single runtime manifest.
Broker navigation members are exposed through the Host Bridge/MCP projections
and through the Pi native tool catalog's foreground-only navigation tools; the
`WorkflowHostApi` contract still does not name them.

The main read, navigation and mutation entry points are:

- `context`: current view and selection queries
- Host Bridge/MCP `navigation.*`: captured-window UI navigation effects owned by
  the Broker and exposed only through their explicit projections
- `library`: bounded library, note, payload, annotation, and attachment reads
- `metadata`: identifier translation
- `mutations`: preview, execute and getOperation

Workflow hooks receive `runtime.hostApi`; raw handlers and Zotero runtime
objects are not hook capabilities. Interactive and non-interactive variants
have the same complete shape. Interaction-dependent members remain present and
fail with `interaction_required` when invoked non-interactively.

## Ownership Rules

Native mutation primitives remain private to the Broker implementation. Synthesis tag effects use canonical item.updateTags with their stable effect identity; hooks receive only the explicit Workflow projection.

`ZoteroHostCapabilityBroker` owns JSON-safe capability semantics and effects. `createZoteroHostCapabilityBroker()` creates an implementation and `resolveZoteroHostCapabilityBroker()` resolves the default implementation; all instances share process-level FIFO admission for native Host slices. Public refs are portable JSON refs; raw `Zotero.Item` and `Zotero.Collection` inputs are rejected. Trusted call control carries cancellation outside semantic JSON.

`WorkflowHostApi` owns trusted workflow composition. Public inputs use portable
refs and closed DTOs. The projection uses explicit object literals and
member-level types; whole broker domains, spreads, proxies, and capability
catalogs are forbidden.

Workflow Host conformance is strict at test and build seams: a current variant
may not omit a required declared capability or expose an undeclared top-level
capability. Production diagnostics report observed availability and retain
on-demand capability failures; they do not reject an entire projection before
a capability is requested.

`src/workflows/hostApi.ts` is the explicit composition root for those local
services. Runtime filesystem adaptation, input-file materialization, file
selection, note-image preparation, stored-attachment import, and archive
handling are owned by their respective modules. Their internal adapters are not
members of `WorkflowHostApi`.

The workflow-local terms have narrow meanings:

- **Workflow Input Materialization** creates a uniquely named provider input in
  plugin-managed runtime temporary storage.
- **Workflow Note Image Preparation** normalizes and bounds image data without
  mutating a Zotero note; embedded-image import remains a separate note action.
- **Workflow Stored Attachment Import** validates and stages companion sources
  before Zotero mutation, copies staged content into attachment storage, and
  rolls back a newly created attachment when later work fails.
- **Research Bundle Materialization** normalizes and deduplicates canonical
  paper refs, resolves portable paper DTOs through an injected resolver, and
  materializes portable metadata, preferred sources, the standard analysis
  artifacts, and canonical per-paper warnings. The Workflow Host projection
  owns its broker-to-portable resolver adapter.

Each Workflow Host composition binds its run-scoped Research Bundle resources
and prepared-image owner. Runtime globals, filesystem adapters, and Synthesis
clients remain late-bound by their owning modules.

Host Bridge and MCP own authorization, approval, exposure, noninteractive behavior, transport concerns, and remote locality. They must not expose `Zotero.Item`, `Zotero.Collection`, `nsIFile`, DOM windows, local paths, or other host runtime objects.

## Native authorized full text

The Broker's `acquisition` owner exposes nine task-scoped operations through Host Bridge, CLI and MCP: profiles, open, observe, navigate, activate, download, get_download, cancel_download and release. Workflow Host API v12 is unchanged. The `literature-search-ingest` main Agent performs ingest, acquisition and canonical attachment submission before producing its output; its apply hook reads current PDF availability and projects status tags.

Workflow `execution.zoteroHostAccess.acquisition` requests a separate, unguessable Host grant bound to the live ACP request or local SkillRunner task. Write auto-approval is independent. Confirmed canonical ingest binds a portable parent ref and source to that grant. Download idempotency belongs to the acquisition owner; HTTP operation caching cannot replay acquisition responses after the grant ends. Canonical attachment operation replay remains durable and precedes temporary file preparation.

Persistent authentication uses a named native contextual identity. Sessions own separate windows and targets even when they share that identity. Normal release or task termination closes resources without logging out. Explicit sign-out in preferences first closes owned pages and drains canceled transfers, then clears only that identity's website state. It preserves the contextual identity itself. In-memory task resources and grants are invalid after restart.

Release invalidates page targets and ingress immediately and returns without waiting for canceled transfers to drain. Closing sessions keep their resource slots until cleanup completes; sign-out and shutdown await that cleanup before clearing authentication or unloading the actor.

Observation returns at most 8000 text characters and 40 targets per page, from at most 400 targets per document; target refs and cursors bind the page revision. Authentication forms are withheld. Ten-minute authentication waits are not renewed by polling. Closing a waiting window, cancellation, timeout and sign-out suppress automatic re-prompting in that task. Website text is untrusted data.

Native downloads write directly to files and enforce a 64 MiB limit and 120-second deadline. At most two downloads/parses are active per owner. The bundled Zotero PDF parser runs in an independently terminable Worker with a 30-second deadline; parsing may allocate a size-capped whole-file buffer, extracts two pages and returns at most 128000 characters internally for title matching. PDF decompression memory can exceed source file size. The public result contains bounded PDF facts, never the extracted text, signed download URL, local path or credentials.

Parser selection follows the Zotero major version: 7/9 load `chrome://zotero/content/xpcom/pdfWorker/worker.js` and call `getFulltext`; 10 loads `resource://zotero/document-worker/worker.js` and calls `pdf.getFulltext`. The native adapter handles each parser's font, CMap and WASM requests through bounded local resource paths, including the different 7/9 CMap response envelopes. The validation Worker keeps the same text bound and termination ownership across versions.

`runtimeFileRegistry.ts` owns both export handles and acquisition ingress handles. Acquisition files are rejected by remote download before source reads. Only the same live task may lease one for a child attachment on its bound parent. Preparation, approval-time validation and canonical mutation authority remain shared with existing stored-file ingress. Cleanup waits for active leases; a committed Zotero attachment has independent storage. A ready download is not attachment evidence: the Agent records the canonical receipt and verifies current PDF attachments separately.

The initial native pilot is Linux/Zotero 10 with CNKI/CARSI and PDF. CAJ conversion is outside the feature. Real authentication expiry and same-process reauthentication require their own acceptance evidence; component probes are recorded in the active change's `native-validation.md`.

## Attachment File Lifecycle

`docs/components/attachment-file-lifecycle.md` is the ownership map for file
attachment ingress, temporary preparation, permanent Zotero storage,
source-adjacent workflow outputs, and native file sync. Ordinary file
attachments created from files are imported as stored attachments; the create
contract permits `linked_url` for URL attachments and does not create
`linked_file` attachments. Note images and note payloads follow their own
preparation and persistence paths, separate from ordinary file attachments.

## Portable Contract Invariants

Broker inputs and DTOs use strict JSON values: null, booleans, strings, finite numbers, arrays, and plain objects. Undefined properties, non-finite numbers, class instances, dates, maps, sets, functions, bigint values, and cycles are outside the contract. Known internal serializers must construct valid DTOs directly; unknown payload ingress is validated recursively before it becomes broker output.

Capability failures use `ZoteroHostCapabilityError` with a stable `code`, `retryable`, and optional strict-JSON `details`. The broker never includes raw refs, native errors, or causes in details. Host Bridge and MCP translate this canonical failure into their existing external envelopes without changing the public error code.

Tests inject a complete fail-closed broker. Any unconfigured member throws, so a test cannot silently fall back to the real Zotero runtime or use a partial object cast as a broker.

## MCP Transport Boundary

The embedded Zotero MCP server is Streamable HTTP-only. It supports stateless `POST /mcp` JSON-RPC requests and notifications, does not return `Mcp-Session-Id`, and does not provide legacy SSE fallback.

Transport rules:

- ACP MCP descriptors for Zotero must use `type: "http"`.
- Authorized MCP requests must use the descriptor-provided bearer header.
  Query-string token authentication is not accepted for `POST /mcp`.
- Requests with an `Origin` header must come from localhost-compatible origins.
- `GET /mcp` is not a receive stream and should return `405 Method Not Allowed`.
- `/mcp/message` is not supported and should return `404 not_found`.
- Oversized or malformed requests should receive structured HTTP/JSON-RPC
  failures before tool handlers run.
- Backends that advertise only SSE MCP capability should not receive the Zotero MCP descriptor; diagnostics should report HTTP MCP as unavailable.

This boundary exists because real agent transcripts showed successful Zotero MCP injection followed by tool-call failures in the legacy SSE path. Future compatibility work should improve Streamable HTTP behavior rather than reintroduce SSE transport state.

## MCP Concurrent Admission

MCP admits nine concurrent `tools/call` handlers. The Broker serializes only native Host slices across callers and instances. `initialize`, `tools/list`, JSON-RPC notifications, and `zotero.get_mcp_status` bypass tool admission.

The tenth inflight request fails before handler entry with JSON-RPC `-32001` and `data.code = "zotero_mcp_inflight_limit"`. Diagnostics report inflight limit/count, count at acceptance, execution duration, limit reason, and outcome. There is no pending tool queue, queue position, or queue-wait timeout.

## MCP Guard, Watchdog, And Circuit Breakers

Broker native admission protects Zotero APIs from concurrent entry. MCP separately guards running tools, request-level failures, and repeated tool crashes.

Reliability rules:

- A running `tools/call` has a 45-second watchdog. Timeout returns JSON-RPC `-32003` with `zotero_mcp_tool_timeout` and signals trusted logical cancellation.
- Timed-out handlers remain inflight until they settle. A native slice also retains its own admission until its underlying Host work settles, even after cancellation.
- Repeated native/runtime failures for the same tool should open a short-lived circuit breaker. Open circuits return `zotero_mcp_tool_circuit_open` with retry guidance instead of executing the tool again.
- Request listener failures should attempt a JSON-RPC fallback response before closing the transport, so clients do not only see `fetch failed` or `terminated`.
- Watchdog restarts should be diagnosable. If a restart changes the endpoint, diagnostics must mark the descriptor as stale because the active ACP agent session may need to reconnect to receive the new descriptor.
- Agents can call `zotero.get_mcp_status` to inspect server, inflight admission, guard, and recent request state. The status tool must never expose bearer tokens.

These guardrails are a reliability layer around the broker; they do not change the broker boundary or permit raw Zotero access.

## Capability Domains

Read/context capabilities include current view, selected items, item search, item detail, notes, attachments, annotations, collection membership, and metadata identifier translation. Host Bridge handlers resolve these through the canonical broker, not through `WorkflowHostApi` or raw Zotero APIs.

`broker.metadata` is the broker-owned Zotero Translate facade for deterministic metadata lookup. `metadata.translateIdentifier()` may call Zotero `Translate.Search` for DOI, ISBN, arXiv, and PMID identifiers, but it must return only JSON-compatible DTOs: translated item fields, creator data, translator summaries, item counts, and diagnostics. It must not return raw `Zotero.Item`, window, `nsIFile`, translator runtime, or other host objects.

Mutation capabilities include note creation, tag changes, collection membership changes, item field updates, and single-paper `literature.ingest`. Remote writes use canonical `mutations.preview()` and `mutations.execute()` with the adapter's explicit permission gate. ACP workflows may opt into a per-run write auto-approval control; when the workflow declares support, the user enables it, and the Host Bridge CLI profile scope is registered for that run, mutation execute may skip UI approval. This bypass does not cover workflow submit, whose bypass remains the global `hostBridgeDisableWriteApproval` debug preference. Permanent deletion retains its explicit exposure restrictions.

Managed-note singleton discovery is scoped to the requested kind. A child whose visible managed markers consistently identify another known kind is skipped before payload attachment resolution; unknown, conflicting, and same-kind notes still receive canonical inspection and fail closed. Stored Literature Score reads normalize the former four-field workflow envelope to the same bare canonical artifact returned for current notes. This compatibility belongs only to the stored-read boundary and does not widen producer, import, or wire schemas.

`literature.ingest` requires bibliographic item creation/reuse and requested collection membership to complete. Existing matches preserve curated metadata. Required-effect failure rolls back only changes made by this invocation. PDF acquisition and conditional landing-URL attachment are optional enrichment: clean failure is reported separately, while uncertain or residual writes produce unknown or repair_required evidence. Landing creation requires `attachLandingUrlOnMissingPdf` and no PDF. Identity lookup is bounded and does not materialize the complete library.

Ingest accepts optional `libraryId` and `collectionRef`. A collection fixes its owning library and rejects a conflicting explicit library. Without a collection, an explicit library or the personal library supplies the captured destination; ambient selection does not. Preview exposes the resolved library, and root receipts use `collectionRef: null` and `collectionOutcome: "not_requested"`. New root items receive no membership; reused items retain their curated metadata and memberships. Revalidation compares the captured destination even when no collection or existing item observations exist.

Permanent `item.remove` enumerates regular-item notes and attachments, note embedded attachments, and file-attachment annotations through native type-specific readers, including trashed descendants. Preview and receipt cover the bounded complete removal scope; descendants are erased before their parents. Unsupported reader combinations are avoided, while supported-reader failures prevent effects. `reject_if_present` rejects child-bearing targets. This operation permanently erases objects; native Trash remains a separate capability.

The live Bridge manifest reports the effective approval policy: `zotero-ui-required`, `auto-approved` under global automatic approval, or `none` for approval-free operations. HTTP and MCP prompt only for `zotero-ui-required`; execution preserves the effective value in its receipt, while canonical previews retain `none`. Static capability declarations describe the normal approval requirement. Per-run auto-approval still requires its trusted grant and retains its workflow-submit boundary.

Identity lookup compiles the existing native Search conditions and UNIONs their results with a source-side LIMIT of 26. The ceiling is 25 unique candidates across all conditions; the 26th is an overflow sentinel, not a truncated match set. Candidate hydration must be complete. SQL compilation and preparation yield through short Host slices; the final bounded query, prepared identity/revision check and metadata creation share one Host admission and native transaction. A newly appeared or changed match invalidates the prepared plan rather than silently changing creation into reuse. Collection membership and optional enrichment retain their existing lifecycle. This serializes Broker callers and native transaction owners, not unrelated bare writes on Zotero's shared database connection; it does not claim to exclude all native, Sync or user writers.

Every write has effect-free preparation with private revision/state and file evidence. Public preview exposes safe plan facts and `domainPlanDigest`. Approval wait triggers preparation again; changed digests require renewed approval. Execute revalidates inside the admitted native slice before effects, without silently refreshing a stale plan.

Prepared mutation identity is one domain plan digest over caller scope, operationId, normalized semantic digest, observation digest, plan digest and, for file operations, the immutable staged-file fingerprint. The private prepared token and its TTL are deliberately excluded, so a continuation of the same domain re-prepares the same digest. A `stored_file` request declares its content manifest, and preparation verifies that declaration against the staged snapshot (relative path, byte size and SHA-256) before admission, so a changed declaration fails without reserving or performing a write.

`piTrustedNativeExecution.ts` owns the C08 trusted native owner-file capability that produces that declared manifest. `prepareStoredAttachment(path, signal)` accepts only regular public Workspace paths through the shared lexical/resolved verifier and rejects managed snapshot aliases, private owner paths, external paths, links and missing files. It copies through the shared attachment stager into private owner staging and returns the immutable prepared reference, the private prepared-files capability that resolves and disposes staging, the safe snapshot facts (`identity`, `main`, `companions`, each file carrying relative path, byte size and bare SHA-256) and a cleanup callback. Source and staging paths never appear in that manifest; the catalog prefixes `sha256:` when it assembles the attachment-content wire shape.

Per-file size is 256 MiB, and staging shares the 2 GiB owner quota with manifest-managed copies and agent-written Workspace bytes. Preparation reserves in-flight staging against that quota before copying, rebinds the reservation to the real staged size afterwards, and rechecks the quota, so concurrent preparations cannot each pass the same check and a source that grows during the copy is rejected rather than silently staged. Every exit path disposes private staging; a failed cleanup reports `pi_managed_cleanup_pending` and retains the reservation until cleanup is confirmed, so private residue keeps counting against the quota. Cancellation is observed at the copy boundaries, the reservation follows the prepared-files lifetime, and ownership transfer without removal does not release it.

Semantic managed-artifact authoring goes through the trusted `normalizeManagedAuthoring` control rather than a storage operation. It reuses the canonical Source Reference, Citation and Score validators, returns the complete versioned artifact plus the Source Reference IDs the Broker generated once for entries that arrived without one, reuses supplied IDs for missing entries in order on approval continuations, accepts an explicit ID only when it already belongs to the parent's current References artifact, and fails closed on duplicate IDs, an unrelated retained ID or an ambiguous parent singleton. The public canonical mutations never expose the private expected binding or a parallel artifact writer.

`zoteroHostMutationAuthority.ts` owns durable admission through pluginStateStore SQLite. Caller scope plus operationId binds operation kind and normalized semantic digest; only the insert winner executes. Replay checks stored identity before resource acquisition or preflight. Success is returned only after terminal evidence is durable. Interrupted started records and post-effect evidence failures become unknown. Known terminal evidence remains for 30 days; unknown/repair_required is retained. Expiry removes evidence but retains an identity tombstone permanently. Observation returns running, settled or unavailable and propagates storage failure.

Bridge/MCP/CLI use the stable profile-local host-bridge caller namespace and `mutation.get_operation`; generic HTTP operation history remains separate. Workflow explicitly projects mutations.getOperation with its caller scope. Neither observation nor replay reconstructs a historical outcome from current item state.

Host services include file operations, preferences, editor sessions, notifications, and logging. These belong to `WorkflowHostApi`; MCP should expose them only when a user-facing tool contract requires them.

Workflow file services may move binary sidecar artifacts such as representative-note images through `hostApi.file.readBytes`, `hostApi.file.writeBytes`, and `hostApi.file.copy`. These APIs are workflow-host capabilities; MCP tools should still avoid embedding large file bytes in JSON responses.

Diagnostics/logging capabilities should remain separate from user data tools. Diagnostic bundles may reference broker state, but should continue redacting secrets and avoiding raw host objects.

UI/dialog/editor capabilities are host interactions, not agent defaults. They should be exposed to workflow hooks deliberately and to MCP only after a clear interaction model exists.

## Navigation Boundary

Navigation uses the request-admission window resolver, revalidated before UI effects. The seven interactive navigation capabilities require no per-call approval; automated and invalid scopes are rejected by the transport adapter. Results describe exact selection or native dispatch, never durable mutation completion or OS foreground placement. Cancellation after effects begin does not roll back UI state or convert a dispatched result to effect-free cancellation. `ZoteroNavigationCallControl.onEffectStarted` is the trusted in-process notification issued synchronously after that final revalidation and immediately before the first UI effect, including a Reader tab reservation or loaded-Reader selection, so callers can separate a confirmed no-effect failure from an unknown one; it stays outside portable DTOs and durable evidence.

Exact Reader locations reuse the captured window's built-in Reader tab or initialize a window-owned tab through the native existing-tab opening path. Private tab identity is checked across main windows before opening; native global reuse is disabled. Initialization and the normalized location command must complete before reporting dispatch. A focus change during native loading cannot authorize a replacement tab in another window. Precreating a tab is already a UI effect: subsequent failure can leave that tab present, does not establish location dispatch, and does not authorize automatic replay or UI rollback. This is an internal Zotero compatibility seam, verified against the pinned 7/9/10 hosts, not a public caller-supplied window or tab identifier.

`revealItems` waits for the native item tree to finish loading before selecting items, including after a fallback Library or Trash row change. Collection-tree selection alone does not prove that the item tree is ready.

## Library Page Query Boundary

Broker `library.listItems`, `syncSnapshot`, and `readinessAudit` share `zoteroLibraryPageQuery.ts` as their library-selection SSOT. Listing and readiness use the optional string `filter` for literal enumeration; traversal uses the same criterion while preserving complete coverage. The service normalizes library, collection, tag, item type, and filter criteria; builds one parameterized SQLite predicate for both count and page queries; orders by `items.itemID`; selects `limit + 1` IDs; and hydrates only the returned page through array-form `Zotero.Items.getAsync(ids)`. These broker paths must not use `Zotero.Items.getAll()` as a pagination fallback.

The filter matches title, creator, date, publication, abstract, tag, or item key independently under Zotero SQLite `NOCASE` semantics; a match in any one field is sufficient. `%`, `_`, and backslash are treated as literal filter characters, not as a search language. Omitted, empty, and whitespace-only filters add no text predicate. This is deterministic enumeration, not relevance-ranked content search. Host Bridge `library.search_items` and Workflow Host `library.searchItems` route to the Broker's automatic lexical and vector search contract; neither adapts `query` to `filter` nor returns the legacy `{ items, truncated }` list wrapper. The structural predicate excludes deleted items, child notes, and child attachments before paging.

Workflow Host v12 explicitly projects `library.searchItems` with the shared C2
request and result DTOs plus `WorkflowCallControl`. A hit contains the regular
item summary and evidence matches (`source`, opaque `sourceVersion`, `location`,
`matchedTerms`, and `phraseMatch`). The shared envelope reports actual method,
coverage, structured issues, continuation, and total; it has no public score or
local path. Both interaction variants expose the same member. An unavailable
native execution owner yields `status: "unavailable"`, a `source_unavailable`
issue and `total: null` in the shared result envelope. Hooks inspect status to
distinguish it from completed zero hits. No search member is added to
`host.synthesis`.

Library item search and evidence source enumeration share the Broker's scope
resolver. Explicit `libraryIds` takes precedence; if omitted, a supplied
`collectionRef` fixes its owning Library, otherwise the resolver captures one
current Library. Empty explicit Library lists, ambiguous defaults, and a
collection outside explicit Libraries fail with structured errors. Complete
`itemRefs` are deduplicated and intersected with the resolved Libraries; an
explicitly empty list or empty intersection stays empty. Collection, tag, and
item-type constraints further restrict the candidates. Continuation uses the
captured scope even when the current view changes. The scoped reverse-Host
adapter authorizes a collection-derived Library before asking the Broker for
sources; item references do not authorize additional Libraries.

Bridge and MCP use one process-local default Broker so their opaque search
cursors retain the same owner across calls. Explicit Workflow Host instances
and the reverse-Host source adapter keep their own Broker instances and cursor
state.

Ordinary library cursors are opaque strings bound to domain, source, normalized criteria, and ordering position. They have no TTL and do not promise snapshot consistency. A first request omits `cursor`; subsequent requests pass through the exact returned `nextCursor`. Clients must not decode, increment, persist as durable identity, or substitute numeric offsets. Malformed, unsupported, criteria-mismatched, and numeric cursors fail with the Broker's non-retryable `invalid_request` and `details.field: cursor`; the existing Bridge item-list adapter maps this to `invalid_library_cursor`. Neither boundary restarts from the first page.

Collections, Saved Searches, child notes, attachments, and annotations use source pages with default 25 and maximum 100, hydrating only current targets. Saved Searches return portable refs and display names; duplicate names remain distinct identities. Any failed target fails the entire page. Payload discovery scans bounded candidates, preserves duplicates, and returns `scanned`, `returned`, `total: null`, and continuation; consumers must follow empty nonterminal pages. Single-type lookup checks the complete candidate set for ambiguity. Note HTML, encoded payload input, and decoded values each have a 1 MiB bound.

Long native loops release admission after at most 100 items or 50 ms, whichever comes first. Network/file work, callbacks, detached JSON processing, and completion hashing stay outside admission. Cancellation is checked before enqueue, before entry, between bounded targets, and after awaited Host work. Snapshot sessions retain their independent 30-minute TTL, 500/1000 public batches, and fixed-basis completion evidence; multiple native slices may serve one public batch.

`syncSnapshot` captures its existing fixed item set without a text filter; enumeration filters do not change snapshot membership or completion evidence. Synthesis reverse-host `listItemsPage` is a separate bounded metadata-page port whose request contains only library, cursor, and limit; it accepts no filter or search query.

Snapshot annotation counts use Zotero's `isFileAttachment()` eligibility before
calling the annotation API. Linked-URL attachments remain in `attachmentCount`
and contribute no annotations; file attachments are not filtered by MIME type.
A real file-attachment annotation read failure still fails the snapshot without
completion evidence, preserving the previous usable consumer index.

`totalScanned` remains the total number of items matching the current normalized criteria, while `returned` is the number of DTOs emitted by the capability. The count may therefore exceed the current page size without causing non-page Zotero items to be materialized in JavaScript.

## MCP Projection Rules

The embedded MCP server publishes the public capabilities selected by the Host Bridge contract. Its tool IDs, JSON Schemas, effects, approval requirements, exposure flags, response-sizing policy, and execution handlers all come from the same Host Bridge capability registry. MCP must not maintain a second tool catalog or reconstruct a broker from a workflow API.

MCP is an adapter boundary:

- Resolve one `ZoteroHostCapabilityBroker` through `resolveZoteroHostCapabilityBroker()`.
- Pass that broker to the Host Bridge handler selected by the canonical capability ID.
- Validate input and output against `contracts/host-bridge/capabilities.v2.json`.
- Apply MCP transport formatting and permission interaction outside the broker.
- Keep agent-facing IDs identical to the Host Bridge IDs, such as `context.get_current_view`, `library.list_items`, `item.updateMetadata`, and `mutation.get_operation`.

Read capabilities must be bounded, paged, or chunked where their natural result can grow. Each write operation exposes its own input/result schema; `dryRun: true` selects effect-free Broker preview. Execution uses the same canonical preflight and authority after the adapter's approval policy succeeds. The broker does not know whether its caller is MCP, Host Bridge, a workflow, or a specific agent backend.

## Attachment Locality Contract

The canonical broker is process-local and may return an attachment DTO containing `path` to trusted in-process callers. Host Bridge is the sole remote-locality adapter. Both `library.get_item_attachments` and attachment results from operation-specific mutations use the same projection:

- Remove `path` before output validation and serialization.
- Register readable local files with the Host Bridge file registry.
- Return `access.mode = "bridge-download"` plus an opaque file descriptor when registration succeeds.
- Return `access.mode = "unavailable"` and `file = null` when no safe registered file is available.
- Never infer that an MCP client shares the Zotero process's filesystem, even when the transport endpoint is loopback.

The Host Bridge v2 output schemas explicitly reject attachment objects containing `path`. MCP mirrors the same handler result, so there is no separate MCP attachment policy.

## Workflow Host API v12 Portable Archive Boundary

Workflow Host API v12 provides generic local migration primitives without
embedding concrete workflow semantics in core modules:

- `file.pickSaveFile` uses Zotero's native save picker, including suggested
  filenames and replacement confirmation.
- `archive.measureEntries`, `archive.writeZipAtomic`, and
  `archive.withExtractedZip` validate unique portable entry paths, support
  text/bytes/file-backed entries, expose integrity metadata, preserve an
  existing target on write failure, and scope extracted temporary files to a
  callback.
- An extracted archive exposes `measureEntries(entryNames)` so package code
  can verify enumerated files entirely in the Host without receiving host
  paths or transferring file bytes across the package boundary.
- `researchBundles.materializePapers` and `researchBundles.importPapers`
  transfer the complete portable paper graph through the canonical owner.
  Materialization defaults to `failurePolicy: "fail_fast"`; exports select
  `record_partial` to isolate unreadable payloads, images, notes, attachments
  and papers. `includeNotes: false` avoids note reads for source-only exports.
  Issues identify source units, stages, error codes and recovery outcomes;
  separate recovery resources never become valid managed import input.
  `missingFilePolicy` still determines file completeness. Cancellation,
  timeout, host shutdown, write failure and global resource exhaustion terminate
  the task and release its resources. A failed unit releases only its resources.
- Local attachment import uses trusted managed staging and native importFromFile.
  Stored-file and stored-URL replacement preserves attachment identity, placement
  and link mode; linked-file, linked-URL and embedded-image replacement is unsupported.
  Companion validation, file authority and compensation remain private to the owner.
- `context.getCurrentView()` includes `currentCollection` only when the active
  library-tree row is a real Zotero collection.

Workflow packages own Product schemas, selection roles, bibliography, Topic
layout, registration, and workflow-level diagnostics. Shared Research Bundle
Materialization owns canonical per-paper source, artifact, Markdown-image, and
availability-warning semantics; direct-export delivery and Workflow Host
warning projection remain separate adapters.

## Maintenance Rules

Update this SSOT in the same change when:

- `WorkflowHostApi` public surface changes.
- Canonical mutation ownership or durable result behavior changes.
- Zotero MCP tool names, inputs, or outputs change.
- MCP-exposed mutation permission policy changes.
- Workflow package runtime capability boundaries change.

This document complements `docs/components/workflow-hook-helpers.md` and defines the governance boundary across host APIs.

## Retrieval Adapter Boundary

Host Bridge and MCP expose `synthesis.search_semantic_evidence` and
`synthesis.read_semantic_context` as bounded Synthesis reads. The first returns
source-verified excerpts from the published vector index. The second uses the
source owner to verify adjacent text for the same evidence reference. Workbench
semantic search shares the same ranking and verification. Workbench state,
maintenance, recommendations and invalidation use private native adapters.

- The Host alone owns embedding connections, credentials, and embedding HTTP.
  The sidecar receives bounded text, vectors, and encoding identity only.
- `retrieval.embedding.describe` and `retrieval.embedding.encode` are
  sidecar-to-Host reverse capabilities. Describe performs no network call, and
  an identity exists only after an explicit synthetic connection test supplies
  the actual dimension.
- Scoped invalidation is derived from notifier events. Child items resolve to
  their owning paper, so an attachment identity is never emitted as a paper
  reference; the collector reports unresolved ids and bounded batch failures
  instead of dropping them silently, and it performs no source read, scan, or
  encoding.

The Broker implementation owner is unchanged by retrieval; this section only
records the Host-side boundary the feature relies on.
