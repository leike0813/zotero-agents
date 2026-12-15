# Synthesis Workbench UI

Workbench UI is a read model over Zotero Library, workflow artifacts, and committed Synthesis sidecar state. It should explain cache status without pretending the cache is a fully synchronized library index.

## UI Read Path

- Home, Topics, Graph, Cleanup, Operations, and option lists read from repository-backed sidecar snapshot state where cache is sufficient.
- Index/library inspection views read current Zotero Library facts directly and join artifact/reference sidecar rows for cache status; they must not treat sidecar rows as the library item list.
- Correctness-sensitive topic source checks and item details should read current Zotero/artifact state through the host/source facade.
- Legacy JSON, canonical projections, and archived files must not appear as implicit fallback rows.
- Debug file inspection belongs in debug tools, not normal Workbench UI.
- Normal Workbench reads must not start library-wide reconciliation or cache refresh.
- Progress, chrome, client, and debug reads are pure queries: they must not update operation lifecycle. Explicit startup reconciliation changes public-maintenance `pending` rows to `continuation_required`, fails public-maintenance `running` rows whose external-effect outcome is unknown, and cancels other stale `running` rows; it never dispatches work.

In debug builds, failed native startup spans are part of the same causal trace
store as RPC, reverse-Host, worker, transfer, and durable-operation spans.
Workbench may show the latest stable startup phase and code and link to the
read-only **Synthesis Sidecar** page in Task Dashboard. The page groups spans by
trace, shows parent/child depth, attempt, dropped counts, allowlisted metrics
and facts, and copies the complete sanitized selected trace. It offers no
retry, restart, repair, or mutation action. Release builds retain neither this
page nor trace context, process tails, trace stores, subscriptions, or patches.

## Home Runtime and Paper Similarity

Synthesis Home is a bounded runtime overview. Its content order is the
four-metric Library Overview, the Sync and Semantic Retrieval panels, then
Focused Topics. The four Library Overview metrics (registered papers,
generated synthesis topics, citation graph nodes/edges, and open review items)
render as a responsive zero-gap semantic KPI strip (4 columns on wide panes,
collapsing to 2×2 and 1 column on narrow widths) with tabular monospace figures
and direct navigation to their owning tabs (`registry`, `artifacts`, `graph`,
and `reviews`). The service panels sit side by side on wide viewports and stack
when space is constrained. Focused Topics retains its paper-count, update-time,
title ordering and eight-topic bound, presenting low-noise cards with freshness
badges, source-material progress indicators, and discovery candidate counts.

Home has one always-visible Preferences entry shared by both service panels.
Connection, endpoint, model, scope, retry-policy, and credential editing belong
to Zotero Preferences. The service panels show only localized runtime status,
current index-task progress, missing and failed counts, and permitted actions.
They do not render service addresses or paths, model ids or dimensions,
publication ids, timestamps, raw diagnostics, logs, or expandable runtime
details. Every Home card uses the shared neutral card treatment and page-chrome
tokens. The sections remain inside the single Home
`.zs-scroll-region`; the wide layout adds no nested scroll owner.

The Host and repository remain authoritative for multiple Host-owned embedding
connections, selected primary and ordered fallbacks, active and pending
identity/scope, credentials, publication, and source-group-atomic index state.
Those facts may gate visible actions, but hidden configuration and diagnostic
details must not enter the Home selection or render signature merely because
they are present in the Host projection. A visible progress change updates only
the progress region; the overview, service status regions, Preferences entry,
Focused Topics, and unrelated Workbench regions retain their DOM identities.

- Retrieval configuration saves and `getState` reads start no index work. A failed state read
  keeps the previous Home state.
- Credentials remain write-only save payloads and never enter a snapshot or log.
  A connection reports dimensions only after an explicit synthetic test, so the
  Host still keeps build actions disabled until a tested compatible identity
  exists; Home does not display that identity.
- Host settings remain authoritative for enabled state, pending identity, and
  pending scope. Native state owns the active identity/scope, published index,
  and progress.
- The existing `retrievalBuildIndex`, `retrievalUpdateIndex`,
  `retrievalRebuildIndex`, `retrievalCancelIndex`,
  `retrievalRetryIndex`, `retrievalContinueIndex`, and
  `retrievalCleanupIndex` Host commands keep their routing, single-flight,
  recovery, and permission gates. If the Host rejects an index maintenance
  request before dispatch, the Workbench shows the failure and the runtime log
  in Task Dashboard contains a Synthesis business error. With debug diagnostics
  enabled, the Synthesis Sidecar trace shows the failed Host operation.
  Index availability comes from the usable
  published index state and is independent from the latest maintenance
  operation. A failed update does not by itself mark a previously usable
  published index unavailable; availability follows the actual published or
  suspended index state, and the maintenance failure is reported separately.
  Missing and failed counts are coverage facts, not availability states.
  Source-group-atomic publication and the independent post-publication cleanup
  tail retain their existing semantics.

### Embedding Preferences

Select metadata, Markdown full text, analysis, and Topic sections in embedding
preferences. Paper sources use the current personal library. To index only
Topics, clear the three paper sources. The Workbench shows the published scope
and the changes that the next explicit rebuild will apply. Opening the Workbench
also resolves saved paper selections against the current personal library.

The embedding editor uses native Zotero `menulist` controls and their `command`
events. Items are added to each `menupopup` before assigning the selected value;
updates to the primary menu yield to the event loop so closing a popup cannot
disable subsequent opens. The model ID uses one editable field with a native
candidate popup; there is no separate filter field or result dropdown. Typing
filters candidates, and the arrow opens the full list. Up/Down moves the active
candidate, Enter selects it, and Escape or Tab closes the popup. Common fields
use a compact aligned grid, with connection creation and deletion beside the
selector. Primary/fallback routing and advanced options are collapsed
initially. The layout stacks labels above fields in narrow windows and uses
system theme colors.

Retrieval configuration lives in Zotero Preferences. The current
preferences/provider control layer stores multiple connections with one
explicit primary and an ordered fallback list. Saving a connection preserves the
current retrieval scope and does not by itself enable, test, activate or index
anything. Deleting a saved connection removes that connection and its encrypted
credential; if it was primary, the primary becomes unset; if it was a fallback,
it is removed while the remaining fallback order is retained. An explicit
selection that references an unknown or deleted connection, repeats a fallback,
or uses the primary as a fallback is still rejected.

The current connection schema accepts the six protocols OpenAI-compatible,
Ollama, TEI, Cohere, Voyage and Gemini; explicit `embeddingUrl`, discovery and
named-header/bearer/none authentication; exact model IDs; dimensions and
prefixes; and common, query and document JSON parameters. Free-form parameters
hold nonsecret request options only; credentials stay in the separate encrypted
authentication value. The shared URL resolver preserves proxy path prefixes and
query parameters, accepts root, API-root and complete endpoint forms, and
retains the prior meaning of an existing `baseUrl` connection. Credentials are
write-only, and a typed credential can be used for an explicit discovery or
save-and-test without appearing in saved snapshots. The embedding URL is derived
automatically from the protocol, base URL and model. A manual URL override is
retained, and clearing it restores automatic derivation.
Query and document prefixes use multiline fields so protocol-significant line
breaks survive preset selection and saving.

The preset catalog contains the six protocol service templates for OpenAI,
Ollama, TEI, Cohere, Voyage and Gemini; the LM Studio, vLLM, Xinference, Azure
OpenAI and Jina provider presets; and local templates for
`qwen3-embedding:0.6b` and `qwen3-embedding:4b`. A preset fills a new unsaved
draft only. The selector displays a preset only for a complete normalized match
of its non-secret connection configuration; changing a matched parameter
displays Custom. Connection names, credentials and primary/fallback routing are
excluded from matching. Private-network examples are absent, and selecting a
preset starts no network request, save, primary/fallback selection, enable,
test, activation or index work.

Preview, save and model discovery read the same unsaved draft. Discovery needs
neither a saved connection nor a model ID. OpenAI, Ollama, TEI, Cohere and Gemini
return only identifiers supplied by their protocol catalogs; Ollama follows tags
with selected-model `show`, Cohere filters embedding models, and Gemini follows
pages and explicit embedding capabilities. The discovery path does not guess
unreturned models. Voyage, Jina and Azure deployment names retain manual model
entry. One shared 15-second operation may read at most 20 pages and 1,000 unique
entries. Discovery keeps the current model ID when it remains in the usable
candidate list and otherwise selects the first candidate. Failure or zero usable
candidates leaves the model input unchanged. Completed entries stay visible with
a partial marker. Cancellation, an owner change or a late result cannot update
the current or another draft. A `show` dimensional hint does not populate the
requested output dimension; only an explicit synthetic probe establishes the
actual dimension.

Plain save persists the draft without a network request. The explicit
save-and-test path validates the complete draft and selection before any
preference or credential mutation. It then persists the nonsecret configuration
and encrypted credential before sending fixed synthetic query and document
inputs. A failed probe leaves the configuration saved and marks it saved but
unverified. Writes for different connections are serialized so one save cannot
lose another connection's credential-list entry; probes remain outside that
write queue and may overlap. If either write fails, it restores both the previous
configuration and encrypted credential and does not probe; the focused
regression covers this rollback. Success binds a separate request-configuration
key and the encrypted credential revision. That test key includes
request-affecting configuration, including endpoint and authentication, and
excludes connection ID, name and discovery. The encoding identity is narrower:
its optional `encodingOptionsKey` hashes only the effective query/document
options and excludes endpoint and authentication. A late result cannot mark a
newer version, including an older probe for the same configuration completing
after a newer success. Fallback selection uses the full effective encoding
identity.

Provider and repository validation is recorded in the
[archived configuration change](../../openspec/changes/archive/2026-11-16-improve-synthesis-embedding-configuration/validation.md).
The focused Preferences UI, provider and settings suites pass 95 tests with two
pre-existing pending cases. A real-host regression preserves multiline prefixes,
applies presets, discovers against an edited unsaved endpoint and opens the
model popup repeatedly with mouse commands and keyboard selection. It also
switches protocols and updates authentication and discovery settings. It passes
on Linux Zotero 7.0.32, 9.0.6 and 10.0.2 using
`ZOTERO_TEST_GREP='embedding preference menus' npm run test:zotero:ui` with each
matching host binary. The test waits for the menu to become visible before
opening it, since catalog loading can complete while Zotero is still showing
the pane. This does not establish live provider
access, Windows/macOS behavior or the complete retrieval acceptance aggregate.
All 11 locale catalogs pass localization governance. Home continues to show
runtime state only and never renders this configuration surface. Ollama uses
`/api/embed`; no automatic legacy `/api/embeddings` fallback is part of the
current provider path.

The current seven-platform sidecar and Host Bridge CLI freshness checks pass,
as do the Windows ACP bridge and dev content-package checks. Plugin build and
root, Sidebar, Dashboard and Synthesis TypeScript checks pass. The fixed
Preferences navigation ID is specified when registering the pane, so the
existing configuration entry opens the plugin page directly.

Paper detail offers a similarity read for the selected evidence paper: title, a
short excerpt and a metadata/generated/weak material label, excluding the seed
and dropping a late result whose owner changed. An unavailable index reports
unavailability rather than lexical substitutes, and similar-paper cards provide
no per-candidate adoption action. Discovery candidates appear only after
publication and stay hints; a candidate becomes a source only through a
successful Topic apply.

Similarity reads metadata abstracts first, then existing explicit structured
digest overview fields, then a weak title-only seed. The current Broker digest
payload is Markdown, so a paper without an abstract or structured overview
uses the weak tier; similarity never extracts a guessed summary from Markdown.

Production quality/performance measurement and the unified current-source
Zotero E2E are not covered here and remain unverified.

## Surface-Scoped Refresh Architecture

### Page ownership

`src/synthesisWorkbenchApp.ts` bootstraps the hosted page with graph vendors.
`src/synthesis/synthesisWorkbenchApp.ts` owns message ordering, current surface
state and page disposal. Shared portable payloads live in
`src/shared/synthesisWorkbenchWireContract.ts`; the host remains responsible
for reads, commands and invalidation.

The HTML supplies fixed `data-role` containers. The chrome renderer mounts
independent Preact roots for navigation, title, sidecar indicator, active
surface and status chrome. Each region compares its own visible selection;
surface payloads and graph pages do not invalidate unrelated chrome. Business
surface projections select the corresponding component under `src/synthesis`.

The hosted outer chrome uses a five-tier `--zs-*`-derived
`color-mix(in srgb, ...)` surface hierarchy (Gecko 115/140 ESR compatible)
shared with offline export shapes:

- `ShellRegion` (`[data-role="synthesis-shell"]`) renders flat borderless
  navigation rows with an active left accent bar across `232px` expanded and
  `56px` collapsed icon-rail states, organizing the eight tabs in their
  preserved order into two localized groups (**Knowledge Synthesis**: Home,
  Topics, Concepts, Citation Graph; **Retrieval & Governance**: Index, Vector
  Search, Tags, Review). When already-loaded cached `home` or `review` surface
  snapshots for the active library report a positive open-review count, the
  Review item shows a read-only scalar count badge (`99+` cap) without issuing
  any additional host reads or widening `ShellRegion`'s equality signature with
  surface payloads.
- `TopbarRegion` (`[data-role="synthesis-topbar"]`) renders a `48px` header
  holding only the active view title and `.topbar-controls` (the native
  `<details>` `SidecarIndicatorRegion`). View-level primary actions and Reader
  `.zs-back-link` stay inside each business surface's own fixed panel header.
- `ChromeRegion` (`[data-role="synthesis-chrome"]`) renders a fixed `32px`
  bottom action statusbar with semantic state indicators, determinate or
  indeterminate progress, and an elevated background jobs popover.
- Core discovery surfaces (**Topics** + **Topic Graph**, **Vector Search**, and
  **Concepts**) mount their titles, segmented mode switchers, filter toolbars,
  and view-level actions inside each surface's fixed `.zs-panel-header` under
  L0–L4 single-scroll ownership:
  - **Topics** keeps search/sort filters alongside its segmented
    `Graph` / `List` / `Grid` switcher, primary `Create Topic`, and
    `Purge Deleted` controls, applying anti-squeeze horizontal scroll fallback to
    its windowed List table and low-noise cards to its windowed Grid while
    preserving `useWindowedRows` / `useWindowedGridRows`, `planned` / `stale`
    lifecycle actions, and stable `Update` labels. **Topic Graph** pairs a
    segmented `hierarchy` / `neighborhood` / `unplaced` mode bar and search input
    with a low-noise canvas, four-type relation legend, right inspector pane, and
    bounded open-only inline relation review queue.
    List and Grid share a 50-topic page and a fixed footer. Search, sorting
    and freshness filtering precede pagination. Switching between List and
    Grid retains the page. A changed filter, order or library starts at page
    one. The footer allows navigation through loaded pages while the Host is
    reading. The final count, last page and page-number input become available
    when both topic and graph reads finish.
    The Host publishes the first Topics batch immediately, then advances
    `topicPage.next_cursor` and `topicGraphPage.next_cursor` independently
    through `state.topics`. A continuation omits the cursor of a finished
    stream and carries the initial graph revision. Each graph batch reads up
    to 250 nodes, 1,000 edges and 500 review items in stable ID order.
    Relations can precede their endpoints. The graph keeps their IDs and
    draws them when both endpoints are visible. Panning and zooming only
    mount nearby cards and links intersecting the viewport.
    Hidden Topics pause after the current read. A failed continuation keeps
    the accepted data and exposes Retry. Once complete, the default hierarchy,
    List and Grid share the readable artifact IDs and non-deleted planned
    IDs. A readable artifact takes precedence over a same-ID plan. Home
    continues to count generated artifacts and shows up to eight cards.
  - **Concepts** keeps search, type/status filters, the concept-overlay toggle,
    alias-audit action, cache-status strip, and bulk-selection delete bar fixed
    above `.concept-table-wrap` as its single primary scroll region with
    anti-squeeze columns and bounded alias chips (at most three visible plus a
    single `+N` overflow chip), paired with a bounded (`max-height: 42%`)
    collapsible inline concept review panel.

Surface refresh failures retain the last successfully loaded content for the
matching owner and report the failure through chrome. A current shell snapshot
is not proof that the selected surface has loaded; only that surface's accepted
snapshot can supply last-known-good data. A failure without such data shows an
error placeholder. Hidden-surface failures preserve the visible business region,
and stale responses remain subject to the existing request-order checks.

The host retains one accepted input per surface, bound to its library and
native query (including Index scope and Review filters). Index, Concepts and
Topics therefore retain their own rows when Review returns a narrower projection
under the same DTO keys. Returning to a clean matching surface reuses that input;
dirty surfaces or changed queries reload only the requested surface. Prewarm and
graph continuation results update the corresponding surface owner.

The page projects business content from that surface's accepted snapshot on
return and during refresh, while operation state comes from current chrome.
Shell snapshots cannot replace cached business content or restore stale pending
operations.

If a business component throws while rendering, the surface mount replaces
only that content with the same error placeholder and reports
`surface_render_failed` to the browser console; shell, topbar, graph owner, and
status chrome remain mounted. A native result that fails protocol validation
is reported as `protocol_result_invalid`. Runtime Logs retain only the surface,
schema reference, and at most 16 `{ keyword, pointer }` violations; response
values and native payloads are never logged.

The Graph region owns its imperative Sigma canvas and camera. Markdown and
topic timelines use bounded imperative islands inside Reader. The Topic
Report's Markdown body and outline are owned by a single bounded island
region; the body renders on first open and keeps its own scroll position,
and same-owner toolbar or pending-command updates MUST NOT rebuild the Topic
Report body DOM. Translation
resolves message keys during projection/rendering from the host envelope;
there is no whole-page reverse text translation pass.

Offline graph and topic exports have separate entries,
`standaloneGraphApp.ts` and `standaloneTopicApp.ts`. They compose only their
required graph/reader modules and handle local interactions without a live
host. The deep-reading graph build uses the graph entry and retains the
existing `citation-graph-synthesis-app.js` asset name.

Workbench UI uses three read-model layers:

- Shell: selected tab, navigation, and persistent surface containers.
- Chrome: statusbar, operation progress, job popover, and local pending action state.
- Surface: one named content area, one of `home`, `topics`, `index`, `review`, `graph`, `tags`, `concepts`, or `reader`.

The native Workbench route validates exactly those shared public surface
names. Critical smoke reads `home` through the same route; internal migration
labels are not accepted as substitutes. Native discovery is client-ready only
when its advertised ordered roster matches the shared ready-roster contract.

Active Workbench hot paths must use surface-scoped messages:

- `ready` initializes shell/chrome and requests the active surface only.
- `selectTab` switches the shell state and requests only the selected surface when it is missing or dirty; switching back to an already loaded clean surface must serve the cached read model.
- operation progress is read through the narrow `SynthesisClient.workbench.readProgress()` projection and updates chrome only.
- local review pending, selection, and drawer state updates only the review/index surface and chrome.
- Review Center filter changes may reload only the Review surface, using the active review tab and filters as query bounds.
- explicit refresh or completed operations invalidate only declared surfaces; hidden invalidated surfaces are marked dirty and are not reloaded until viewed or explicitly refreshed.

Workbench state sent to the native client is strict JSON. Optional selections
are removed from the object when cleared; `undefined` must never cross the
client boundary as an object value. A malformed optional UI field therefore
cannot poison subsequent sidecar commands.

The monolithic full Workbench snapshot is debug-only. It must not be used by `ready`, `selectTab`, `setFilters`, operation progress polling, local review actions, or graph layout checks. Startup warmup may prefill only lightweight chrome by default. Content surfaces must be loaded when visible, explicitly requested, or scheduled through a bounded surface list; they must yield before phase work starts and must not show a Zotero ProgressWindow or block the first Workbench paint.

Chrome is not a content surface. It may read operation rows, cache-basis rows, storage status, and local pending command state, but it must not read Citation Graph nodes/edges, Index rows, Review proposal evidence, Tag/Concept projections, or Topic Graph data.

The Rust production application owns chrome and every named Workbench surface
projection over the production repository. Chrome remains a bounded operational
query and cannot substitute for content surfaces. The TypeScript Workbench host
routes both chrome and surfaces through the native `SynthesisClient`, manages
surface-scoped UI state, and joins only the bounded Zotero facts that require
reverse-Host authority. No plugin repository or shadow canary services a normal
Workbench read.

Zotero Library item notifications are UI read-model invalidations, not sidecar synchronization events. Parent item add/modify/delete/trash/refresh notifications mark the Index surface dirty because the Zotero title/year/creator rows shown there are direct-read SSOT data. Custom-column repaint notifications carry a UI-only marker and do not invalidate Index or consume related-item sync echoes. Ordinary native refresh notifications retain their data semantics. If Index is visible, Workbench may debounce and reload only the Index surface; if it is hidden, it must remain dirty until selected. This invalidation must not start `refreshReferenceSidecarNow`, must not rebuild graph/tag/concept caches, and must not change `synt_cache_basis`.

### Vector search

The Vector search tab follows Index and opens on Semantic search. Its fixed
`.zs-panel-header` hosts the title, active-index and service status badges, a
segmented `Semantic search` / `Index contents` switcher, an independent
Preferences button, and the collapsible Index details/maintenance disclosure.
Submit a paper or Topic query to read ranked, verified excerpts with tabular
relevance badges. The minimum similarity filter applies locally. When a ranked
source has changed, the verifier can use up to 25 further candidates to fill the
page. The view reports incomplete verification, an empty index scope, service
failures and results hidden by the filter separately. When a request fails, the
notice includes a selectable diagnostic code. The explorer allows up to five
minutes including queue time. Query encoding has up to 90 seconds, with 30
seconds each for exact scoring and excerpt verification. The view keeps already
verified excerpts when verification reaches its deadline.

Index contents displays a paginated, anti-squeeze table inside a single scroll
region with non-wrapping metadata cells and inline expandable fragment slices.
Library, source and status filters apply before pagination. Expand a row to read
a bounded page of verified previews and fragment ranges. Browsing requires no
query embedding. Switching between the two views retains their controls and
reading positions. Publication changes invalidate previous page cursors.

Index maintenance uses the same operations as Home. The first build uses the
planned scope. After publication the panel shows the indexed scope and identifies
saved changes that will take effect on rebuild. Coverage gaps and maintenance
progress describe the indexed material. Connection settings and synthetic tests
are available in Preferences.

### Index paging, details and session reuse

The native query matches all parents in the selected library and scope in
serial source batches of 25. Search is literal and case-insensitive over existing
Index fields, including references that have not been expanded. Coverage and
binding filters apply before pagination. Each displayed page contains at most
100 matching parents; children consume no parent slots.

The host shows a loading state before the first native response. On a cold
open, it publishes up to five targeted summaries first. A separate scan
continues establishing the exact matching total while summaries are loaded.
Changing the query or explicitly refreshing replaces the old scan owner
immediately. Page readiness and query completion are separate states. The
fixed footer offers icon-only first,
previous, next and last controls and an editable one-based page number.
While counting is unfinished, the footer shows a separate animated count status;
the total-page field keeps a known total or a static unknown marker. Last-page
and arbitrary-page jumps remain disabled until counting completes. Counting
failure stops the indicators and preserves accepted rows and any known total.
The table shows its own end-of-page
spinner only while that page is loading. Search dispatch is debounced by 300 ms
and waits for IME composition to finish.

Native registry requests carry the normalized query and a projection:
`matches` returns only matching source references with source continuation
metadata, `summary` reads current-page readiness and counts by `sourceRefs`,
and `references` hydrates selected source details without readiness reads.
Source scans needing no coverage filter skip readiness. All Reference joins are
source-bound. Empty matching batches with a continuation remain nonterminal.
Legacy reads without page options remain bounded to 100 source rows.

The opaque basis binds library, normalized query, Host snapshot and repository
revision. The repository revision advances with committed changes to Reference
artifacts, raw rows, bindings, and redirects. Operation progress and retrieval
writes do not invalidate a continuation. Index reads the revision and the
Reference review counts through the read pool. Continuations require the
same basis. New source enumeration can
rebind the Host snapshot after validating the remaining basis; notifier-driven
generation checks isolate Host changes. Failed reads retain accepted content
and stop loading indicators. Retry starts a fresh Index read at page one.

The Reverse Host readiness check reads generated notes and their payloads,
including citation basis and literature-score validation. Parent PDF and
Markdown attachment readiness belongs to the full Library artifact projection.
The generated readiness read consumes the caller's cancellation and deadline.
Generated readiness and Reference artifact scans bound concurrent parent reads
so that Reference refresh leaves capacity for foreground Index reads.

Navigation uses the ordered matching source directory and targeted summary reads
of up to five parents per request to bound Host readiness work within the RPC
deadline. A page change retains search and
filters, clears expansions on success and starts at the top. Details merge only
references and counts into their summaries. Parents and reference children share
one measured virtual sequence, preserving visible anchors during append,
hydration and collapse. Referenced scope hydrates its selected parents' matching
children; library scope expands all children.

The session LRU retains up to four normalized queries and 8 MiB of serialized
UTF-8 data, including matching directories and visited pages. Entries bind the
library and query to service instance and invalidation revisions. Reopening
starts at the first page; an incomplete closed query enumerates afresh with new
cursors. Within an open Workbench, switching tabs keeps the current Index page,
expansion, focus and scroll. A live scan accepts its in-flight batch, pauses while
hidden, then resumes at its next unconsumed cursor on return. The live cursor is
runtime-owned and never enters the session LRU. Hidden Index measurement and
animation frames are suspended; library/query changes reset the view owner.
Directories have a 2 MiB in-memory bound; oversized queries still count every
match and locate uncached pages through bounded rescans. Library and Index
changes invalidate retained data even when every Workbench page is closed.

Vocabulary and staged Tags use the shared measured window, grouping each tag's
main and detail rows under its stable identity. Only the viewport, bounded
overscan and focused row are mounted. Selection and select-all still refer to
the filtered set; scrolling sends no Host action. Rating stars use one SVG
outline and clipped fills, preserving accessible numeric ratings across scaling.
Index and Review are separate hot paths. Index may load a bounded current-library page and a small open-review drawer slice. Library summaries include item identity, artifact coverage, the Literature Analysis score, reference counts and tag regulation status. Collapsed rows omit raw references. Artifact existence and Literature Analysis score are read for the current page through the Host Broker's `library.artifacts.readiness` projection, which is also used by Zotero Library custom columns. The sidecar and Workbench do not scan or decode managed-note payloads to reconstruct those facts. The score drives the five-star Rating column and the Analyze action: incomplete three-piece output runs full analysis, a complete three-piece output without a valid score runs score-only, and a complete scored item disables the action. Score-note and score-payload attachment notifications invalidate only the Index read model.

For library summaries the sidecar checks only the requested items against
the published `synt_tag_audit_active` rows by library ID and item key.
The host maps `library_id` and `item_key` to `libraryId` and `itemKey`
before the page receives the row. Both actions remain visible on library
items. Regulate tags is enabled only for `needsTagRegulation: true`.
Opening Index does not start an audit. Publishing an audit or acknowledging
regulation invalidates both Tags and Index, including cached Index pages.
Reference children have no item actions. Truncated titles and IDs retain
their full text on hover.

Referenced-only mode may load a bounded raw-reference page and the matching source rows. Index must not load the Review Center proposal page. Review Center applies active tab, status, kind, confidence, search, cursor, and limit before SQLite materialization. Reference rows cross the boundary as `registry.matchProposals` and `registry.cleanupProposals` with only their canonical/target context; Concept rows use `concepts.reviewItems` with candidate concepts; Topic Graph uses suggested `topicGraph.edges`, low-confidence `topicGraph.reviewItems`, and their endpoint nodes. `reviews` contains the aggregate summary only. Review reads must not route through the Index sidecar row builder or read child note payloads.

When a child note exceeds the Broker note-payload byte limit, the Broker maps
the private codec failure to the public `resource_limited` taxonomy. Explicit
artifact scanning records a bounded `decode_error` for that note and continues
its maintenance page; Index readiness remains a separate Broker projection.

Hosted Workbench HTML, stylesheet, and application bundle use one coordinated
UI revision token. Topic Report panels span the full workspace when no concept
outline is present; the first opened report therefore retains a nonzero,
scrollable body without requiring the page to be opened again.

## Cache Status and Operations

Workbench should expose sidecar projections as cache:

- last refreshed time and scope when available;
- basis or policy version when useful;
- artifact scan counts, changed references count, and binding-review recommendations for reference sidecar refresh;
- `missing`, `refreshing`, `ready`, `stale`, or `failed` status;
- degraded states when graph/reference cache is absent;
- explicit refresh, repair, or review actions.

Do not show stale cache as a Zotero Library error. A stale graph cache should not block literature digest, topic create/update, or source check.

Citation Graph empty states and layout failure banners use localized status
messages. Raw diagnostic keys and error messages stay out of these notices.
Structured failure details are available in the debug disclosure.

Workbench status must combine two sources without collapsing them:

- running/failed/completed command progress comes from `synt_operation`;
- Reference Sidecar and Citation Graph cache readiness comes from `synt_cache_basis`.

Workbench must not infer Reference Sidecar or Graph readiness from legacy sidecar state files, legacy sidecar index files, legacy graph index files, graph manifests, or other projection files.

Workbench must not read or render Synthesis dirty queues, WorkItems, WorkRuns, startup reconcile, or queue aggregates. These are removed implementation targets.

Explicit operations should show:

- submitted/queued/running/waiting/failed/completed state;
- source and label;
- determinate progress only when `current/total` or fixed phase count exists;
- indeterminate progress when work is real but total is unknown.

Reference sidecar refresh should expose stage-aware progress from real counts: scanned source items/artifacts, changed references artifacts, extracted raw references, canonical matches, and binding candidates. A broad refresh that has not discovered a total yet must stay indeterminate until a real total exists.

Do not invent percentages.

Queue aggregates and debug work listings are not part of the active UI contract. Debug views may inspect explicit operations and cache diagnostics only.

Advanced Reference Matching appears under Index and Review as an explicit review workflow. The Index fact tables continue to show accepted binding facts and unbound derived state; open proposals are displayed in the review drawer and Review Center with Accept/Reject actions. The Review Center also lets users manage prior decisions: accepted proposals can be reopened, rejected, or deleted, and rejected proposals can be reopened, accepted, or deleted. Changing an accepted proposal must revoke the binding or redirect fact created from that proposal. Running advanced matching must require confirmation because it may run heavier binding and canonical dedupe logic than refresh.

Reference Sidecar refresh/retry and advanced matching run/retry route through no-argument `SynthesisClient.references` commands. These commands do not carry UI progress callbacks; the existing 500 ms `workbench.readProgress()` poll remains the progress source. Refresh and advanced matching keep their confirmations, while both retry actions remain confirmation-free.

Canonical revision Accept/Reject, single proposal actions, batch proposal decisions, single/batch canonical merge, metadata update, and archive route through strict `SynthesisClient.references` commands. The Workbench owns input aliases, trimming, default actions, batch filtering and canonical mapping, manual target mapping, boolean confirmation coercion, and metadata patch alias normalization. The client boundary validates canonical identifiers, action enums, merge pairs, bounded metadata fields, and manual-target discriminators. Proposal decisions in one batch commit independently and return per-item results, so a missing proposal does not discard valid decisions. Receipt reuse is valid only while the affected proposal status still equals the receipt's committed after-state; an intervening reopen, reject, retarget, reverse, or delete invalidates the older receipt. These commands retain command single-flight and singular `diagnostic` handling, add no confirmation dialog or progress callback, and keep plural `diagnostics` as supporting detail. Merge commands refresh Index/Review/Graph, metadata/archive refresh Index/Review, and only batch canonical merge uses deferred start.

Concept KB rebuild, display-text update, review actions, and deletion route through strict `SynthesisClient.concepts` commands. The Workbench owns identifier trimming, review action selection, optional merge targets, and single/batch deletion aliases; the client boundary accepts only the four Concept display fields, strict review actions, and non-empty deletion batches. Rebuild keeps its protected confirmation and deferred start but carries no UI progress callback; persisted Workbench progress polling remains the progress source. Only review actions use singular `diagnostic` failure handling, and all four commands refresh Concepts/Review. Concept queries and checkpoint export remain on their current paths.

Topic artifact deletion and purge plus discovery-hint rejection and restoration route through strict `SynthesisClient.topics` commands. Delete and purge retain their destructive confirmations and immediate single-flight execution; deletion still surfaces a returned domain reason when the Topic is not found. Topic lists carry only discovery count/status. Reader Topic Detail owns the bounded Discovery section: at most 20 open candidates with Reject actions and 20 rejected candidates with Restore actions, both using the strict `TopicDiscoveryCandidate` DTO and literature identity as the missing-title fallback. Discovery-hint actions return the same DTO, retain trimmed identifiers, empty-ID skipping, singular `diagnostic` handling, and selected-surface refresh, so the refreshed Topic Detail remains authoritative and plural domain diagnostics remain reviewable results. Delete and purge refresh Home/Topics. These commands add no progress callback, streaming state, deferred start, or identifier aliases; Topic queries and mirror operations remain on their current paths.

Topic Graph projection rebuild, edge acceptance/rejection, and review actions route through a distinct `SynthesisClient.topicGraph` capability rather than Citation Graph. Rebuild keeps protected confirmation, deferred start, persisted progress polling, and its current Home-only refresh while carrying no UI callback. Edge actions retain trimmed identifiers, empty-ID skipping, their shared decision single-flight key, and singular diagnostic handling. A low-confidence review approval is terminal: it atomically writes the `confirmed` edge and closes the review as `approved`, with no second confirmation step. Both decisions mark the rebuildable Topic Graph index stale without starting rebuild. Confirming a `broader_than` relation refreshes the persisted discovery cascade, whether it arrives through a direct edge accept or through an approved `broader_than` review; a refresh failure is reported as a warning after the relation commit. The three mutations refresh Home/Topics/Graph/Review. The Topics graph relation review area lists only still-open work: `suggested` edges and `open` review items. Confirmed or rejected edges and approved or rejected reviews are terminal and leave that area; the Review Center shows them only when the status filter is `accepted` or `all`.

Tag Vocabulary validation, projection rebuild, regulator export, canonical/staged mutations, and import preview/apply route through `SynthesisClient.tags`. They retain their existing single-flight arguments, confirmation, start timing, progress polling, clipboard ownership, strict DTOs, domain transactions, and Home/Tags refresh behavior.

All five WebDAV runtime commands route through `SynthesisClient.sync.webDav`. The Workbench acquires a fresh client inside the existing single-flight closure for every command, preserves action trimming and the `keep_local` default, and keeps run/retry failure-state handling separate from pause/resume/conflict result handling. Only `syncWebDavNow` remains deferred; pause, resume, retry, and conflict resolution start immediately. Sync polling and the chrome refresh fast path are unchanged. State/configuration/credential/connection-test projections remain outside this command capability, and production Workbench has no full-service import.

Canonical merge proposals must show readable source and target reference titles when matcher evidence provides them. Internal canonical ids are fallback diagnostics, not the primary decision text.

## Sync Status and Conflict Review

The Workbench Sync panel is a runtime surface. WebDAV base URL, remote path,
username, retry policy, and encrypted credential state are owned by Zotero
Preferences, reached through the always-visible Home Preferences entry. Home
does not render addresses, paths, timestamps, sanitized connection-test
diagnostics, execution logs, or an expandable details area, and it never
displays or accepts a password.

When WebDAV configuration is complete, Workbench enables runtime actions only
when present in service-provided `allowedActions`: `syncWebDavNow`,
`pauseWebDavSync`, `resumeWebDavSync`, and `retryWebDavSync`.
Existing Host command routing and permission gates remain unchanged. An idle
sync state is labeled Ready, never Synced.

When WebDAV Sync enters `blocked_conflict`, Home shows only the localized
conflict status and a `Resolve conflicts` action. The action opens a
page-local native dialog containing the existing conflict asset, reason, short
base/local/remote hash summaries, and the service-provided conflict actions.
Only actions present in the service projection are enabled. Closing the dialog
or pressing Escape returns focus to `Resolve conflicts`. When refreshed service
state no longer reports a conflict, the dialog closes automatically.

Conflict actions are service-defined semantic commands: `keep_local`,
`use_remote`, `save_remote_copy`, `mark_needs_attention`, and
`clear_after_manual_edit`. Workbench must not locally invent behavior.

The native resolution request accepts `keep_local` and `clear_after_manual_edit`. The first resolves the report and queues export. The second retries sync and can encounter the conflict again. The service advertises `save_remote_copy` for a blocked conflict, but the request decoder rejects that action before a file is written. The conflict remains open. The service does not advertise `use_remote` or `mark_needs_attention`.

## Graph UI

- Show all library nodes by default.
- Project external visibility after the active topic, kind, role, and low-signal filters. A target with fewer than two distinct currently visible library sources stays out of the visual projection, and at least two distinct sources admit the target to the default projection. Repeated reference instances or evidence edges from one library paper do not increase the source count.
- Keep every edge hidden at rest. Selection and pointer hover are independent interaction owners: their incident edges are shown as a union, while explicit edge selection keeps that edge visible. Default external admission controls mounted topology, not a separate always-visible edge tier; library nodes may remain visible without an edge.
- Keep single-source external nodes and their edges outside the Workbench overview WebGL, SVG, hover, and selection topology. Shared layouts include their coordinates; deep-reading standalone exports use neighborhood visibility to display the complete bounded coordinate intersection.
- Public Graph pages retain the overview projection. Shared layout input admits library, shared external, then single external nodes in stable ID order under the 20,000-node/80,000-edge bounds; every selected edge has both endpoints in the projection.
- Treat selection and pointer hover as presentation-only state over the default topology. When they differ, show the union of their default-projection incident edges; leaving the pointer target removes only its transient emphasis. Same-query page merges preserve valid pointer state, titles, and incident-edge presentation, while query or graph-basis changes discard transient pointer state without changing selection.
- Aggregate filtered raw citation rows into one deterministic visual edge per directed endpoint pair before feeding Graphology or SVG. Keep raw rows for details; show distinct incoming library papers separately from normalized citation-record count.
- Give default nodes that arrive without coordinates a deterministic fallback near a visible incident-node anchor. Slice merges preserve known coordinates and do not replace the continuation-page request owner.
- Apply the declared standalone projection mode before the first WebGL frame and in the SVG fallback. Overview remains the default; deep reading selects neighborhood mode. Reapplying unchanged filters preserves that mode and its node set; edges remain hidden at rest and selection/hover reveal incident edges.
- If graph cache is stale and graph rows still exist, render the latest usable graph and show `refreshCitationGraphCacheIncrementalNow` when stale delta metadata is available; after a successful stale refresh, the host may run scoped related-items sync for the final affected source refs. Full rebuild remains the fallback when no delta is recorded.
- If graph cache is failed but graph rows still exist, render the latest usable graph and offer `rebuildCitationGraphCacheNow`.
- If graph cache is missing, show a clear cache state and run `rebuildCitationGraphCacheNow` from the primary manual rebuild action. Sidecar-changing actions mark graph stale instead of starting source-slice graph refresh.
- If graph structure exists but layout is missing/stale, draw what is available and offer `manualRecomputeLayout`.
- Show in-graph layout waiting feedback only when the current graph has no usable coordinates. Once usable coordinates exist, keep that graph mounted and interactive during later recomputation and report progress only through the status bar.
- Route manual and automatic layout recomputation through one host-owned `SynthesisClient.graph` coordinator. Manual recomputation is forced, automatic recomputation retains the layout-ready and graph-hash guards, rendering never mutates layout, and `graph_application_busy` converges by observing existing work without an error toast.
- Accept fallback Workbench actions only from the runtime's exact frame window, and apply latest-wins sequencing to chrome/progress reads so an older Running response cannot overwrite a terminal state. Only an actual `refreshing` layout state may display layout-refresh activity.
- Route full rebuild, incremental refresh, and failed rebuild retry through no-argument `SynthesisClient.graph` commands. These commands do not carry UI progress callbacks; the existing 500 ms `workbench.readProgress()` poll remains the progress source.
- If graph cache is stale, failed, or missing, show a visible cache badge and keep topic workflows available.
- Graph search is explicit: typing in the control does not refresh the surface until `Search` is pressed; `Clear` resets search immediately.
- Graph edges should indicate direction with directed arrow rendering and target-tinted edge color. Pointer hover takes precedence only for the direction color of an edge incident to both interaction owners. Hovering any node must show its title, including external references and nodes with an importance or current-paper halo, without changing the selected node or its drawer.

Graph data rebuild and layout rebuild must remain different UI actions. Layout rebuild never repairs missing graph data.

The Graph surface owns one persistent Sigma stage, renderer, canvas set, and WebGL context set for the Workbench document lifetime. Sidebar, selection, drawer, status, snapshot, and tab updates must reuse that surface; model changes use `setGraph()` rather than renderer teardown. A hidden Graph surface remains mounted and inert without `display:none`, and host resize bursts are coalesced before one visible resize/refresh.

Workbench teardown dispatches child `pagehide` before removing the browser. The
Graph region cancels its callbacks and observers but does not call Sigma's
explicit WebGL context-loss path; browser removal lets the owning Zotero
docshell release the canvas and context together.

The top bar contains a compact sidecar status indicator derived only from the
supervisor's bounded public health projection. Color and label communicate the
current lifecycle at a glance; hover, keyboard focus, or opening the indicator
shows lifecycle, recovery, version/instance suffix, and compute-pool state.
Foreground observation is coalesced and updates chrome only. It must not reload
a content surface or expose repository paths, tokens, payloads, or raw errors.

## Review and Overrides

Review & Overrides should be user-facing and compact:

- show durable decisions in one management entry point;
- allow user to remove or change decisions;
- show why a decision exists in human terms;
- avoid exposing raw hashes unless in debug mode.

Examples of manageable decisions:

- rejected discovery hint;
- accepted reference-binding decision;
- accepted or rejected advanced reference match proposal;
- ignored cleanup proposal;
- user-confirmed merge/delete override.

Review queues should be bounded and batchable. Reference binding, merge, and dedupe review are explicit workflows. If candidate generation detects a very large duplicate or reference-resolution candidate set, the UI should show an aggregate diagnostic with filters and bulk actions instead of rendering thousands of individual cards.

The Review items metric in the Home Library Overview comes from the snapshot's
review summary or already-loaded domain arrays. It does not depend on opening
the Review tab to initialize review data.

## Heavy Surfaces and Offline Export Parity

Topic Detail Reader, Citation Graph, Index/Registry (including Canonical Revision Workbench and Index Review Drawer), Tags, and Review Center share the same low-noise `--syn-*` / `--zs-*` desktop console chrome and Gecko 115-safe styling while preserving all existing state machines and imperative islands:

- **Topic Detail & Artifact Reader**: Keeps `.zs-back-link` first in the fixed `.zs-panel-header`, horizontal section tabs (`overview` through `report`, plus `citation_graph` in standalone topic export), first-open Topic Report DOM identity (`frame` / `outline-slot` / `scroll-body`), readable Markdown/KaTeX prose (`1.65` line-height), bounded horizontally resizable `EvidenceDrawer` (`300px`–`560px` with pointer drag and keyboard Left/Right support), high-contrast baseline-aligned bottom `TimelineIsland`, and `DigestModal` representative image + stale/unavailable states.
- **Citation Graph**: Keeps the persistent WebGL Sigma mount untouched across chrome updates and tab switches; separates cache actions (`Incremental Refresh` / `Rebuild Cache`) from layout actions (`Force` / `Radial` / `Components` segmented selector + `Recompute Layout`), keeps explicit `Search` / `Clear` submit semantics, and adds a dependency-free close button in the right selection inspector drawer.
- **Index, Canonical Revision Workbench & Index Review Drawer**: Uses segmented `all` / `library` / `referenced` scope tabs in the fixed panel header, preserves coverage and 6-state binding filters, anti-squeeze horizontal scroll fallback on virtualized parent/expanded-reference and canonical tables, fixed bottom icon pagination, and flat pending-queue styling without altering 25-source scanning, 100-row paging, or 8 MiB session LRU semantics.
- **Tags & Review Center**: Unifies fixed `.zs-panel-header` toolbars, `.syn-table-frame` scrollers (single L3 scroller on `.tags-table-wrap` and bounded `max-height: 45%` L4 import preview), `open` / `accepted` / `all` quick filter pills alongside full status/kind/confidence filters, highlighted sticky queued-batch bars (`Queue` -> `Apply Pending` / `Clear Pending`), all six reference decision actions, and Gecko 115-safe JS-positioned `ReviewTargetPicker` overlays.
- **Standalone Offline Exports (`standaloneTopicExport`, `standaloneGraphOnly`)**: Mount cleanly in light and dark themes with `body.synthesis-standalone-export` viewport sizing, zero undefined tokens without `page-chrome.css` or `icons.css`, and synchronized `skills_src` / `skills_builtin` deep-reading graph renderer templates.

## Dangerous Actions

Dangerous actions require:

- visible warning copy;
- first confirmation dialog;
- exact typed confirmation phrase;
- backend confirmation validation;
- success/failure status update;
- snapshot refresh after success.

Dangerous cache actions should describe that Zotero Library is not deleted or overwritten unless the action explicitly says it will call Zotero APIs. Sidecar cache reset is different from Zotero Library mutation.
