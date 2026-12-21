# Synthesis Workbench – Übersicht

Synthesis Workbench ist eine Plattform für vertiefte Literaturanalyse, bereitgestellt von Zotero Agents. Sie verwandelt Ihre Bibliothek in ein strukturiertes Wissensnetzwerk und unterstützt Themensynthese, Zitationsanalyse, Konzeptverwaltung und kontrolliertes Vokabularmanagement.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench Home" title="Synthesis Workbench Home" loading="lazy" /><figcaption>Synthesis Workbench Home</figcaption></figure>

## So öffnen Sie es

1. Öffnen Sie das Dashboard / den Synthesis Workspace über die **Symbolleisten-Schaltfläche** oder das **Menü**
2. Wechseln Sie im Workspace Tab zur **Synthesis**-Ansicht

## Alle Oberflächen (Seiten)

Synthesis Workbench hat acht Navigationsoberflächen:

| Oberfläche | Funktion | Doku |
|------------|----------|------|
| **Home** | Bibliotheksübersicht mit Einblicken, Sync- und semantischer Retrieval sowie Trendthemen | [Details](#doc/synthesis%2Fhome) |
| **Topics** | Themenliste und -verwaltung: 3 Ansichtsmodi (Graph / Raster / Liste), Themen erstellen und aktualisieren, Themensuche und -sortierung | [Details](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | Konzept-Wissensbasis-Verwaltung: vierschichtige Struktur aus Konzepten / Sinnvarianten / Aliasen / Relationen, überlagerbar auf Themen-Graph und Reader | [Details](#doc/synthesis%2Fconcepts) |
| **Graph** | Zitationsgraph-Visualisierung (force-directed / radial / Komponenten – 3 Layouts), mit Themenfilterung und Knoten-/Kanteninteraktion | [Details](#doc/synthesis%2Findex-and-citation) |
| **Index** | Canonical-Reference-Index: Paper-Registry-Ansicht (Paper-Liste + Zitationszeilen + Bindungsstatus), Canonical-Reference-Ansicht (Suche / Zusammenführung / Umleitung / Deduplizierung) | [Details](#doc/synthesis%2Findex-and-citation) |
| **Vektorsuche** | Semantische Suche in Papers und Topic-Abschnitten, Prüfung des veröffentlichten Index und Indexwartung | [Details](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | Verwaltung des kontrollierten Tag-Vokabulars + Genehmigung automatischer Tagging-Vorschläge | [Details](#doc/synthesis%2Ftags) |
| **Review** | Review-Zentrale für Zitations-Matches, Konzepte und Vorschläge zu Beziehungen im Themen-Graphen | [Details](#doc/synthesis%2Freview) |

Der Reader ist die Topic-Detailoberfläche, die von Topics aus geöffnet wird. Sie enthält Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References und Report.

## Kernkonzepte

### Persistenter Zustand

Die Zotero-Bibliothek bleibt die maßgebliche Quelle für Einträge, Metadaten, Tags, Sammlungen, Notizen, Anhänge und native Relationen. Synthesis speichert abgeleitete Indizes und Review-Zustand in einer SQLite-Sidecar-Datenbank und angewendete Topic-Inhalte in versionierten Verzeichnissen.

**Persistenz-Stammverzeichnis:** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # Aktive Synthesis-SQLite-Datenbank
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # Maßgeblicher Inhalt eines angewendeten Topics
│       ├── sidecar/**                        # Altbestand, Migration, Sync oder Diagnose
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` enthält Zeilen der Synthesis-Artefakt-Sidecars, kanonische Referenzen und Bindungen, Graph-Caches, Review-Entscheidungen und weiteren abgeleiteten Laufzeitzustand. Ein gültiger `data/synthesis/topics/<topicPathId>/current`-Baum ist die einzige Laufzeitautorität für den angewendeten Inhalt dieses Topics. Ist ein `current`-Baum ungültig, wird nur dieses Topic nicht verfügbar. Andere Topics werden weiterhin unabhängig verarbeitet.

Dateien unter `data/synthesis/sidecar/` dienen der Migration älterer Daten, expliziten Exporten, der Vorbereitung von Sync-Vorgängen oder der Diagnose. Sie sind nicht der normale Lese- und Schreibspeicher der Workbench. WebDAV tauscht dauerhafte Assets aus und repliziert nicht die aktive SQLite-Datenbank.

Beenden Sie Zotero für eine vollständige lokale Sicherung. Kopieren Sie das Zotero-Datenverzeichnis einschließlich des Ordners `zotero-agents` mit Datenbank und Topic-Dateien. Verknüpfte Anhänge außerhalb des Datenverzeichnisses müssen separat gesichert werden.

### Reference Sidecar

Ein Reference Sidecar ist ein Index der angehängten Artefakte für jedes Paper. Wenn ein Workflow ein Literaturobjekt verarbeitet und eine Zusammenfassung, Referenzliste und Zitationsanalyse erstellt, werden diese Artefakte als strukturierte Notizen (Zotero Notes) an das Objekt angehängt. Das Sidecar-System durchsucht diese Notizen und zeichnet den Artefaktstatus (vollständig / teilweise / fehlend) im Index auf.

**Sidecar-Scan-Zyklus:** Der Sidecar wird zu folgenden Zeitpunkten zum Scannen ausgelöst:

- Nach Abschluss einer Workflow-Ausführung und dem Schreiben der Artefakte
- Wenn eine explizite Sidecar-Aktualisierungsoperation ausgelöst wird
- Wenn das System beim Start veraltete Sidecar-Daten erkennt

**Artefakttypen:**

| Artefakt | Beschreibung |
|----------|-------------|
| `digest` | Paper-Zusammenfassung (Markdown) |
| `references` | Referenzliste (JSON) |
| `citation_analysis` | Zitationsanalyse-Bericht (JSON) |

Sidecar-Daten dienen als primäre Eingabe für den Canonical Reference Index – das System extrahiert Zitationsdatensätze aus dem Referenz-Artefakt, erstellt kanonische Referenzen und versucht dann, sie mit Bibliothekseinträgen abzugleichen und zu binden.

### Datenfluss

```
Zotero Library
    │
    ├──→ Workflow-Ausführung (Literature Analysis / Deep Reading)
    │         │
    │         ↓
    │   Artefakt-Notizen (Zusammenfassung / Referenzen / Zitationsanalyse)
    │         │
    │         ↓
    │   Scan des Reference Sidecar
    │         │
    │         ↓
    │   state/synthesis.db
    │         ├──→ Canonical Reference Index und Bindungen
    │         ├──→ Projektionen und Review-Zustand des Zitationsgraphen
    │         └──→ Projektionen für Konzepte, Themen-Graph und Tags
    │
    ├──→ Anwendung eines Topics
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics und Reader
    │
    ├──→ Vector-Search-Index (aus ausgewählten Paper- und Topic-Quellen)
    │
    └──→ Dauerhafter WebDAV-Austausch ←→ entfernte WebDAV-Sammlung
```

## Voraussetzungen

In der Workbench können Sie die aktuelle Bibliothek öffnen und durchsuchen. Für einen Synthese-Workflow installieren Sie das [offizielle Workflow-Paket](#doc/installation) und wählen in den Workflow-Einstellungen ein kompatibles Backend. Die Vektorsuche verwendet eine eigene Embedding-Verbindung und einen eigenen Index.

## Nächste Schritte

- [Home-Dashboard](#doc/synthesis%2Fhome) – Bibliotheksübersicht und Sync-Status anzeigen
- [Vektorsuche](#doc/synthesis%2Findex-and-citation#vector-search) – Einbettungsdienst konfigurieren, Index erstellen und semantische Suche ausführen
- [Einstellungen](#doc/preferences#vector-retrieval) – Vector-Retrieval-Verbindungen und Indexquellen einrichten
- [Tag-Verwaltung](#doc/synthesis%2Ftags) – Das kontrollierte Tag-Vokabular verwalten
- [Index & Zitationsgraph](#doc/synthesis%2Findex-and-citation) – Mehr über Referenzindexierung und Zitationsnetzwerke erfahren
- [Themensynthese erstellen](#doc/synthesis%2Ftopic-synthesis) – Themenanalysen erstellen
- [Review-Zentrale](#doc/synthesis%2Freview) – Zitations-Matches, Konzepte und Themen-Graph-Vorschläge prüfen
- [Konzept-Wissensbasis](#doc/synthesis%2Fconcepts) – Kernkonzepte verwalten
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) – Dauerhafte Datensynchronisierung konfigurieren
