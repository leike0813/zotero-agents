# Index & Citation Graph

## Index Surface

On the Synthesis Workbench → Index page, you can manage the Canonical Reference Index. The Index sidebar uses a bulleted-list icon. The Index surface contains **two sub-views**:

### Registry View

Displays a list of all tracked papers in the library, with each row showing a paper and its coverage status:

- **Paper Information**: Title, author, year
- **Coverage**: Complete / Partial / Missing (coverage status of the three artifact types: digest, references, citation analysis)
- **Expand Row**: When expanded, shows the paper's reference list, with each citation marked by its binding status (unbound / candidate / accepted / rejected)
- **Filter**: Filter by scope (all / library / cited), coverage, or search

Search and filters apply across the selected library and scope. Each page contains
up to 100 matching papers; expanded references do not consume page slots. Use the
bottom arrow controls or enter a page number to navigate. The total is counted in
the background; the last-page control and page-number jump become available when
counting finishes. A spinner at the end of the table indicates that the current
page is still loading.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index.webp" alt="Synthesis Index Registry View" title="Synthesis Index Registry View" loading="lazy" /><figcaption>Synthesis Index Registry View</figcaption></figure>

### Canonical Reference View

Displayed when the active indexing tool is switched to "Revise Canonical":

- **Canonical Reference List**: Deduplicated canonical reference records
- **Search & Filter**: Filter by binding status, graph visibility, redirect status, or whether duplicate candidates exist
- **Actions**: Metadata editing, merge duplicate references, create redirects, view review items

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index_canonical-revision.webp" alt="Synthesis Index Canonical Reference Revision View" title="Synthesis Index Canonical Reference Revision View" loading="lazy" /><figcaption>Synthesis Index Canonical Reference Revision View</figcaption></figure>

## Canonical Reference Index

The Canonical Reference Index is the core index of the Synthesis system, performing deduplication and canonicalization of all references from papers in the library. It obtains raw citation data from the Reference Sidecar (see the "Reference Sidecar" section in [Overview](#doc/synthesis%2Findex)) and forms the index through extraction, canonicalization, and match binding.

### Features

- **Full-text Search**: Search across all canonicalized references
- **Metadata Editing**: Modify citation record metadata
- **Merge**: Merge duplicate reference records (automatically creates redirects)
- **Redirect**: Point one reference to another canonical record
- **Review**: View quality review items for citation matching
- **Deduplication**: Discover potential duplicate references

### Reference Record Types

| Type | Description |
|------|-------------|
| **Bound** | Associated with an item in the Zotero library |
| **External** | Known literature not in the current Zotero library |
| **Unresolved** | Extracted from references but not yet identified |

## Reference Matching Pipeline

Reference matching is the process of automatically establishing associations between references extracted from papers and items in the Zotero library. The system uses a **two-stage model** to balance performance and accuracy.

### Two-Stage Model

#### Stage 1: Lightweight Sidecar Refresh

Runs during regular operations (e.g., after digest application), scans sidecar status, compares citation artifact hashes, and only processes references that have changed. **Does not run advanced deduplication or index building**, only performs lightweight canonical assignment and binding.

- Trigger: After workflow execution completes and writes artifacts, or via explicit refresh operation
- Scope: Incremental (only changed references)
- Match by `citeKey` or by an exact normalized title and year.

#### Stage 2: Advanced Citation Matching

An explicitly triggered deep matching operation. Builds a complete citation match index and runs comprehensive matching and deduplication algorithms.

- Start Advanced Reference Matching in the Workbench and confirm the run.
- Scope: Full
- Algorithm: Multi-strategy matching + clustering deduplication

:::caution Performance Note
Advanced citation matching, refreshing the index, and rebuilding the Citation Graph are computationally intensive. Since Zotero uses a single host process architecture, these operations may cause brief UI stutters during execution. Please be patient. This issue is planned to be addressed in a future architectural refactoring.
:::

### Matching Strategies

| Strategy | Match Basis | Confidence | Description |
|----------|-------------|------------|-------------|
| DOI Matching | DOI identifier | Deterministic | Exact match, auto-accepted |
| arXiv Matching | arXiv ID | Deterministic | Exact match, auto-accepted |
| Title Similarity | Fuzzy title matching | High / Medium / Low | Uses standardized titles and compact titles for similarity calculation |
| Author + Year | Author names and publication year | Medium / Low | Combines author normalization and year range for matching |

Advanced Reference Matching can also use DOI, arXiv and URL-derived identifiers, citeKey, compact title, title/author/year evidence, and controlled fuzzy comparisons. Deterministic or high-confidence binding facts may be written automatically. Low, suggested, or ambiguous results become review proposals. External fuzzy deduplication is review-only and cannot create redirects automatically.

Lightweight Sidecar Binding stays narrower. It binds a unique exact normalized `citeKey`, or resolves a unique record from the exact `normalized_title` plus year map. It does not perform DOI, arXiv, or ISBN matching and does not run the advanced deduplication pipeline.

### Confidence Levels

| Level | Description | Recommended Action |
|-------|-------------|-------------------|
| `deterministic` | Deterministic match | Auto-accept |
| `high` | High confidence | Acceptable |
| `medium` | Medium confidence | Recommend review |
| `low` | Low confidence | Requires review |
| `review` | Requires human judgment | Must review |

### Clustering Deduplication

The advanced matching stage performs clustering deduplication on canonical references. The algorithm process:

1. Build a deduplication record for each canonical reference (including eligibility filtering and bibliographic noise analysis)
2. Pairwise comparison produces cluster edges (identifier exact match, title canonical match, fuzzy title match, etc.)
3. Edges are aggregated into clusters and sub-clusters
4. Records deterministic or high-confidence facts and creates review proposals for low, suggested, or ambiguous cases

Low-confidence matches (for example `contained_extension_risk`) never trigger automatic redirects and require user review. External fuzzy deduplication remains review-only.

### Review Surface

In the [Review Hub](#doc/synthesis%2Freview), you can view and process citation match proposals, accepting or rejecting them one by one.

## Vector Search {#vector-search}

**Vector Search** is the Synthesis Workbench tab for semantic retrieval. In Preferences, the matching configuration section is named **Vector Retrieval**; on Home, its service card is named **Semantic Retrieval**. All three views use the same Host-owned embedding configuration and published index state.

### Configure and test embeddings

1. Open **Zotero → Settings → Zotero Agents → Vector Retrieval** ([Preferences](#doc/preferences#vector-retrieval)). Turn on **Enable vector retrieval**.
2. Add a connection or select an existing one. Give it a name that identifies the endpoint and model.
3. Choose the protocol: OpenAI-compatible, Ollama, TEI, Cohere, Voyage, or Gemini.
4. Enter the service URL and the exact model ID. You may use **Discover models** to list models advertised by the service, but discovery does not establish embedding dimensions.
5. Configure authentication as none, a bearer token, or one custom header. Credentials are stored separately and encrypted.
6. In **Advanced options**, set dimensions only when the service requires an explicit output size. Configure optional query and document prefixes plus `common`, `query`, and `document` JSON parameters when the model expects them.
7. Under **Primary and fallback connections**, select the primary connection and add fallbacks in the desired order.
8. Select index sources: **Item metadata**, **Attachment full text**, **Analysis content**, and **Include topic sections** as needed. To index only Topics, clear all three paper sources.
9. Choose **Save** to persist the draft without network access or index work, or **Save and test** to run the fixed synthetic query/document probe.

A successful test records the endpoint, authentication, model, actual dimensions, prefixes, and effective encoding options. A failed test leaves the configuration saved and marks it saved but unverified. Changing the endpoint or credential invalidates the prior test. Changing encoding options changes the index identity and requires an explicit rebuild.

### Build, publish, and maintain the index

1. Open **Vector Search** from the Workbench tab or follow the Home **Semantic Retrieval** card.
2. Expand **Index details and maintenance**. Compare the published scope with pending settings before choosing an operation.
3. If no usable index is published, choose **Build index**.
4. If the active and pending identities and scopes are compatible with the published index, choose **Update index** for incremental work.
5. If the identity or scope differs, or any effective encoding option changed, choose **Rebuild index**.
6. While work is running, use **Cancel** when it must stop. If a task requires continuation, use **Continue**. For a failed or canceled task, use **Retry**.
7. **Clean up / retry candidates** repairs candidate state separately from publication.

Build and rebuild operations publish source group by source group. Compact metadata and full-text groups are published atomically with their own completeness checks, while Topic and analysis groups use the same source-group boundary. For a large index, group-by-group publication can run across a substantial period after the early groups become usable. Cleanup runs as an independent post-publication tail. A failed latest maintenance or cleanup does not invalidate an earlier usable publication by itself. Completion, coverage gaps, failures, and a separate tail issue are reported independently.

### Query the index

1. In **Vector Search → Semantic search**, enter a question or phrase.
2. Choose **Papers** or **Topics** as the target.
3. Optionally set **Minimum cosine similarity** to filter weak results.
4. Open a result in Zotero, or open the relevant Topic section in the Reader.

The foreground query budget is five minutes, including admission to the shared embedding queue. Inside that limit, query encoding has 90 seconds, exact scoring has 30 seconds, and source verification has 30 seconds. A timed-out phase preserves verified hits and reports reduced coverage. **Index contents** filters by library, source type, and status before paging. Expanding a row shows navigable fragment ranges only for sources whose current content still verifies against the published index.

## Citation Graph

The Citation Graph visualizes the papers in the library and their references as a network graph. The graph data is built as a SQLite projection and can tolerate a certain degree of data staleness (not a real-time mirror).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/citation-graph.webp" alt="Synthesis Citation Graph" title="Synthesis Citation Graph" loading="lazy" /><figcaption>Synthesis Citation Graph</figcaption></figure>

### Node Types

| Node | Color | Description |
|------|-------|-------------|
| `library_paper` | Blue | Papers already in the Zotero library |
| `external_reference` | Green | Known references not in the library |
| `unresolved_reference` | Gray | Extracted but unidentified references |

### Edge Information

Each citation edge contains:

- **mention_count**: Number of times cited
- **primary_role**: Primary citation role (e.g., background, comparison, support, contrast)
- **aux_roles**: List of auxiliary roles
- **role_evidence**: Basis for role determination

### Graph Metrics

The citation graph can calculate various metrics to help identify core papers and influential works:

| Metric | Description |
|--------|-------------|
| **Citation Count** | Total number of times a paper is cited |
| **PageRank** | Node importance score based on graph structure |
| **Foundation Score** | Degree to which it serves as foundational work in the field |
| **Frontier Score** | Degree to which it represents frontier work |

### Visualization Layouts

| Layout | Description | Use Case |
|--------|-------------|----------|
| **Force (Force-Directed)** | ForceAtlas2 (Rust) layout | Explore overall structure |
| **Radial** | Expand around a selected node | Analyze a paper's citation network |
| **Components** | Group by connected components | Discover independent citation clusters |

### Interactive Operations

- **Zoom / Pan**: Freely browse the graph
- **Hover**: View node labels and basic information
- **Click Node**: Open the corresponding paper item in Zotero
- **Filter**: Filter displayed citations by role, topic, or node type
- **Toggle Low-Signal Citations**: Show/hide low-citation-count edges
- **Depth Slider**: Control the expansion depth of the citation network

### Topic Filtering

You can filter the citation graph by topic to show only papers and citation relationships related to specific topics. Topic scopes are displayed in the graph with different colors and groupings.

## Next Steps

- [Review Hub](#doc/synthesis%2Freview) — Review citation match and deduplication proposals
- [Create Topic Synthesis](#doc/synthesis%2Ftopic-synthesis) — Create topic analyses based on citation networks
- [Home Dashboard](#doc/synthesis%2Fhome) — View library insight metrics
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Sync citation binding data across devices
