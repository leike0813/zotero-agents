# Home Dashboard

Home is the first page you see when opening Synthesis Workbench. It summarizes library coverage, Sync and Semantic Retrieval services, pending review work, and trending topics.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Home Dashboard" title="Synthesis Home Dashboard" loading="lazy" /><figcaption>Synthesis Home Dashboard</figcaption></figure>

## Library Insights Cards

The top of the page displays a set of statistics cards showing the current state of the Synthesis system:

| Metric | Description |
|--------|-------------|
| **Registered Papers** | Total number of papers included in the Canonical Reference Index |
| **Topic Count** | Number of topic syntheses created |
| **Graph Nodes** | Total number of nodes in the citation graph (library papers + external references) |
| **Graph Edges** | Total number of citation relationships in the citation graph |
| **Sync Status** | Current WebDAV Sync queue state |

These metrics help you quickly understand the structuring level and synthesis progress of your library.

## Sync and Retrieval

Home has separate cards for WebDAV Sync and Semantic Retrieval.

### WebDAV Sync

The Sync card shows the current queue state, such as Ready, Queued, Syncing, Paused, Disabled, uncleared conflict, or failure. **Ready** means that no pending sync work is known. It does not prove that a synchronization operation succeeded.

The available buttons come from the server's current `allowedActions`. A normal configured queue can expose **WebDAV Sync now**, **Pause WebDAV**, **Resume WebDAV**, and, after a failure, **Retry WebDAV**. When an asset conflicts, open **Resolve conflicts** to inspect the affected assets. The detailed choice-by-choice behavior is documented with [WebDAV Sync conflict handling](#doc/synthesis%2Fwebdav-sync#conflict-handling).

Auto Sync and Auto Retry are off by default. Auto Sync uses a five-second trailing debounce after canonical writes. Auto Retry uses a bounded schedule of 60 seconds, 5 minutes, 15 minutes, and 30 minutes. Retry timers do not survive a restart.

### Semantic Retrieval

The **Semantic Retrieval** card reports whether vector retrieval is enabled, whether an index is published, the active and pending model/dimension identities, publication status, source-group progress, and coverage or failure counts. Use its settings link to open **Zotero → Settings → Zotero Agents → Vector Retrieval**. The complete setup, build, and query path is in [Vector Search](#doc/synthesis%2Findex-and-citation#vector-search).

## Review Items Panel

The Home page can display a quick preview of pending review items:

| Review Category | Description |
|-----------------|-------------|
| **Citation Matches** | Pending citation-item binding proposals |
| **Concepts** | Pending concept, sense, and alias suggestions |
| **Topic Graph Relationships** | Pending inter-topic relationships |
| **Tag Suggestions** | AI-suggested tags awaiting approval |

Each category displays a badge with the number of pending items. Click to navigate to the corresponding sub-tab in the [Review Hub](#doc/synthesis%2Freview).

## Trending Topics

The lower section of the page displays a card list of trending topics, sorted by the number of associated papers. Each card contains:

- **Topic Name** — Click to enter the topic detail page
- **Paper Count** — Number of papers covered by the topic
- **Summary Preview** — Topic description excerpt
- **Action Buttons** — Open topic, update topic

When there are multiple active topics, use the "View All" link to browse the complete list on the Topics page.

## Next Steps

- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configure cross-device sync for Synthesis data
- [Review Hub](#doc/synthesis%2Freview) — Handle citation match, concept, and topic graph review items
- [Index & Citation Graph](#doc/synthesis%2Findex-and-citation) — Manage the Canonical Reference Index
