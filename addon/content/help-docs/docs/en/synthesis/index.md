# Synthesis Workbench Overview

Synthesis Workbench is a deep literature analysis platform provided by Zotero Agents. It transforms your library into a structured knowledge network, supporting topic synthesis, citation analysis, concept management, and controlled vocabulary management.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench Home" title="Synthesis Workbench Home" loading="lazy" /><figcaption>Synthesis Workbench Home</figcaption></figure>

## How to Open

1. Open Dashboard / Synthesis Workspace via the **toolbar button** or **menu**
2. Switch to the **Synthesis** view in the Workspace Tab

## All Surfaces (Pages)

Synthesis Workbench has eight navigation surfaces:

| Surface | Function | Docs |
|---------|----------|------|
| **Home** | Library overview dashboard: library insights, WebDAV sync status, and trending topic cards | [Details](#doc/synthesis%2Fhome) |
| **Topics** | Topic list and management: 3 view modes (graph / grid / list), create and update topics, topic search and sorting | [Details](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | Concept knowledge base management: four-layer structure of concepts / senses / aliases / relations, overlayable onto the topic graph and reader | [Details](#doc/synthesis%2Fconcepts) |
| **Graph** | Citation graph visualization (force-directed / radial / component — 3 layouts), with topic filtering and node/edge interaction | [Details](#doc/synthesis%2Findex-and-citation) |
| **Index** | Canonical Reference index: paper registry view (paper list + citation rows + binding status), canonical reference view (search / merge / redirect / deduplicate) | [Details](#doc/synthesis%2Findex-and-citation) |
| **Vector Search** | Semantic retrieval: search papers and Topic sections, inspect published index contents, and operate index maintenance | [Details](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | Controlled tag vocabulary management + automatic tagging suggestion approval | [Details](#doc/synthesis%2Ftags) |
| **Review** | Review hub: citation match, concept, and topic graph relationship proposals | [Details](#doc/synthesis%2Freview) |

Reader is the Topic Detail surface opened from Topics. It contains the Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References, and Report sections.

## Core Concepts

### Persistent State

Zotero Library remains the authoritative source for items, metadata, tags, collections, notes, attachments, and native relations. Synthesis stores its derived indexes and review state in a SQLite sidecar database, and stores applied Topic content as versioned directories.

**Persistence root:** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # Live Synthesis SQLite database
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # Applied Topic source of truth
│       ├── sidecar/**                        # Legacy, migration, sync, or debug files
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` holds Synthesis artifact sidecar rows, canonical references and bindings, graph caches, review decisions, and other derived runtime state. A valid `data/synthesis/topics/<topicPathId>/current` tree is the only runtime authority for that Topic's applied content. If one `current` tree is invalid, only that Topic becomes unavailable; other Topics continue independently.

The files under `data/synthesis/sidecar/` support legacy migration, explicit exports, sync staging, or diagnostics. They are not the normal Workbench read/write store. WebDAV exchanges durable assets and does not replicate the live SQLite database.

For a complete local backup, quit Zotero and copy the Zotero data directory, including the `zotero-agents` directory with its database and Topic files. Back up linked attachments stored outside that directory separately.

### Reference Sidecar

A Reference Sidecar is an index of the attached artifacts for each paper. When a workflow processes a literature item and generates a digest, reference list, and citation analysis, these artifacts are attached to the item as structured notes (Zotero Notes). The Sidecar system scans these notes and records artifact status (complete / partial / missing) into the index.

**Sidecar scan cycle:** The sidecar is triggered to scan at the following times:

- After a workflow execution completes and writes artifacts
- When an explicit sidecar refresh operation is triggered
- When the system detects stale sidecar data at startup

**Artifact types:**

| Artifact | Description |
|----------|-------------|
| `digest` | Paper digest (Markdown) |
| `references` | Reference list (JSON) |
| `citation_analysis` | Citation analysis report (JSON) |

Sidecar data serves as the primary input to the Canonical Reference Index — the system extracts citation records from the references artifact, establishes canonical references, and then attempts to match and bind them to library items.

### Data Flow

```
Zotero Library
    │
    ├──→ Workflow Execution (Literature Analysis / Deep Reading)
    │         │
    │         ↓
    │   Artifact Notes (Digest / References / Citation Analysis)
    │         │
    │         ↓
    │   Reference Sidecar scan
    │         │
    │         ↓
    │   state/synthesis.db
    │         ├──→ Canonical Reference Index and bindings
    │         ├──→ Citation Graph projections and review state
    │         └──→ Concept, Topic Graph, and tag projections
    │
    ├──→ Topic application
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics and Reader
    │
    ├──→ Vector Search index (derived from selected paper and Topic sources)
    │
    └──→ WebDAV durable exchange ←→ remote WebDAV collection
```

## Prerequisites

Open the Workbench to inspect the current library. To run a synthesis workflow, install the [official workflow package](#doc/installation) and select a compatible backend in the workflow settings. Vector Search has its own embedding connection and index.

## Next Steps

- [Home Dashboard](#doc/synthesis%2Fhome) — View library overview, sync status, and Semantic Retrieval
- [Vector Search](#doc/synthesis%2Findex-and-citation#vector-search) — Configure the embedding service, build the index, and run Semantic search
- [Preferences](#doc/preferences#vector-retrieval) — Set up Vector Retrieval connections and index sources
- [Tags Management](#doc/synthesis%2Ftags) — Manage the controlled tag vocabulary
- [Index & Citation Graph](#doc/synthesis%2Findex-and-citation) — Learn about reference indexing and citation networks
- [Create Topic Synthesis](#doc/synthesis%2Ftopic-synthesis) — Create topic analyses
- [Review Hub](#doc/synthesis%2Freview) — Review citation matches, concepts, and topic graph proposals
- [Concept Knowledge Base](#doc/synthesis%2Fconcepts) — Manage core concepts
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configure durable data sync
