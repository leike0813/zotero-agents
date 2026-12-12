# Home-Dashboard

Home ist die erste Seite beim Öffnen von Synthesis Workbench. Sie fasst Bibliotheksabdeckung, Sync- und semantische Retrieval-Dienste, ausstehende Reviews und Trendthemen zusammen.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Home Dashboard" title="Synthesis Home Dashboard" loading="lazy" /><figcaption>Synthesis Home Dashboard</figcaption></figure>

## Bibliothekseinblicke-Karten

Der obere Bereich der Seite zeigt eine Reihe von Statistik-Karten, die den aktuellen Zustand des Synthesis-Systems anzeigen:

| Metrik | Beschreibung |
|--------|-------------|
| **Registrierte Papers** | Gesamtanzahl der im Canonical Reference Index enthaltenen Papers |
| **Themenanzahl** | Anzahl der erstellten Themensynthesen |
| **Graph-Knoten** | Gesamtanzahl der Knoten im Zitationsgraphen (Bibliothekspapers + externe Referenzen) |
| **Graph-Kanten** | Gesamtanzahl der Zitationsbeziehungen im Zitationsgraphen |
| **Sync-Status** | Aktueller Warteschlangenstatus der WebDAV-Synchronisierung |

Diese Metriken helfen Ihnen, den Strukturierungsgrad und den Synthesefortschritt Ihrer Bibliothek schnell zu verstehen.

## Sync und Retrieval

Home zeigt getrennte Karten für WebDAV Sync und semantische Retrieval.

### WebDAV Sync

Die Sync-Karte zeigt den aktuellen Warteschlangenstatus, etwa Ready, Queued, Syncing, Paused, Disabled, einen nicht bereinigten Konflikt oder einen Fehler. **Ready** bedeutet, dass keine ausstehende Sync-Arbeit bekannt ist. Es belegt nicht, dass eine Synchronisierung erfolgreich abgeschlossen wurde.

Die verfügbaren Schaltflächen stammen aus den aktuellen `allowedActions` der Serverantwort. Eine normal konfigurierte, nicht pausierte Warteschlange kann **WebDAV Sync now**, **Pause WebDAV** und **Resume WebDAV** anbieten, nach einem Fehler außerdem **Retry WebDAV**. Bei einem Asset-Konflikt öffnet **Resolve conflicts** die betroffenen Assets. Bedingungen und Auswirkungen der einzelnen Konfliktentscheidungen stehen unter [Konfliktbehandlung in WebDAV Sync](#doc/synthesis%2Fwebdav-sync#konfliktbehandlung).

Auto Sync und Auto Retry sind standardmäßig aus. Auto Sync verwendet nach kanonischen Schreibvorgängen eine zurückgesetzte Wartezeit von fünf Sekunden. Auto Retry folgt einem begrenzten Zeitplan von 60 Sekunden, 5 Minuten, 15 Minuten und 30 Minuten. Wiederholungszeitgeber werden nach einem Neustart nicht fortgesetzt.

### Semantische Retrieval

Die Karte **Semantische Suche** zeigt, ob die Vektorsuche aktiviert ist, ob ein Index veröffentlicht wurde, welche Identitäten für Modell und Dimension aktiv beziehungsweise ausstehend sind, den Veröffentlichungsstatus, den Fortschritt der Quellgruppen sowie Abdeckungslücken und Fehler. Der Einstellungslink öffnet **Zotero → Einstellungen → Zotero Agents → Vector Retrieval**. Der vollständige Ablauf für Konfiguration, Aufbau und Abfrage steht unter [Vektorsuche](#doc/synthesis%2Findex-and-citation#vector-search).

## Review-Elemente-Panel

Die Home-Seite kann eine Schnellvorschau ausstehender Review-Elemente anzeigen:

| Review-Kategorie | Beschreibung |
|------------------|-------------|
| **Zitations-Matches** | Ausstehende Zitations-Objekt-Bindungsvorschläge |
| **Konzepte** | Ausstehende Konzept-, Sinn- und Alias-Vorschläge |
| **Themen-Graph-Beziehungen** | Ausstehende Themenübergreifende Beziehungen |
| **Tag-Vorschläge** | KI-vorgeschlagene Tags, die auf Genehmigung warten |

Jede Kategorie zeigt ein Badge mit der Anzahl der ausstehenden Elemente. Klicken Sie, um zur entsprechenden Unter-Registerkarte im [Review-Hub](#doc/synthesis%2Freview) zu navigieren.

## Trendthemen

Der untere Bereich der Seite zeigt eine Kartenliste von Trendthemen, sortiert nach der Anzahl der zugehörigen Papers. Jede Karte enthält:

- **Themenname** – Klicken Sie, um die Themendetailseite zu öffnen
- **Paper-Anzahl** – Anzahl der vom Thema abgedeckten Papers
- **Zusammenfassungsvorschau** – Auszug der Themenbeschreibung
- **Aktions-Schaltflächen** – Thema öffnen, Thema aktualisieren

Bei mehreren aktiven Themen verwenden Sie den "Alle anzeigen"-Link, um die vollständige Liste auf der Themen-Seite zu durchsuchen.

## Nächste Schritte

- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) – Geräteübergreifende Synchronisierung für Synthesis-Daten konfigurieren
- [Review-Zentrale](#doc/synthesis%2Freview) – Zitations-Match-, Konzept- und Themen-Graph-Review-Elemente bearbeiten
- [Index & Zitationsgraph](#doc/synthesis%2Findex-and-citation) – Den Canonical Reference Index verwalten
