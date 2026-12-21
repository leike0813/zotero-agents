# Index & Zitationsgraph

## Index-Oberfläche

Auf der Seite Synthesis Workbench → Index können Sie den Canonical Reference Index verwalten. Die Index-Oberfläche enthält **zwei Unteransichten**:

### Registry-Ansicht

Zeigt eine Liste aller verfolgten Papers in der Bibliothek, wobei jede Zeile ein Paper und seinen Abdeckungsstatus zeigt:

- **Paper-Informationen**: Titel, Autor, Jahr
- **Abdeckung**: Vollständig / Teilweise / Fehlend (Abdeckungsstatus der drei Artefakttypen: Zusammenfassung, Referenzen, Zitationsanalyse)
- **Zeile aufklappen**: Zeigt beim Aufklappen die Referenzliste des Papers, wobei jede Zitation mit ihrem Bindungsstatus markiert ist (ungebunden / Kandidat / akzeptiert / abgelehnt)
- **Filter**: Nach Umfang (alle / Bibliothek / zitiert), Abdeckung oder Suche filtern

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index.webp" alt="Synthesis Index Registry View" title="Synthesis Index Registry View" loading="lazy" /><figcaption>Synthesis Index Registry View</figcaption></figure>

### Canonical-Reference-Ansicht

Wird angezeigt, wenn das aktive Indexierungswerkzeug auf "Revise Canonical" umgeschaltet wird:

- **Canonical-Reference-Liste**: Deduplizierte kanonische Referenzdatensätze
- **Suche & Filter**: Nach Bindungsstatus, Graph-Sichtbarkeit, Umleitungsstatus oder ob Duplikat-Kandidaten vorhanden sind, filtern
- **Aktionen**: Metadatenbearbeitung, Duplikat-Referenzen zusammenführen, Umleitungen erstellen, Review-Elemente anzeigen

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index_canonical-revision.webp" alt="Synthesis Index Canonical Reference Revision View" title="Synthesis Index Canonical Reference Revision View" loading="lazy" /><figcaption>Synthesis Index Canonical Reference Revision View</figcaption></figure>

## Canonical Reference Index

Der Canonical Reference Index ist der Kernindex des Synthesis-Systems, der Deduplizierung und Kanonisierung aller Referenzen aus Papers in der Bibliothek durchführt. Er bezieht Roh-Zitationsdaten aus dem Reference Sidecar (siehe Abschnitt "Reference Sidecar" in der [Übersicht](#doc/synthesis%2Findex)) und bildet den Index durch Extraktion, Kanonisierung und Match-Bindung.

### Funktionen

- **Volltextsuche**: Über alle kanonisierten Referenzen suchen
- **Metadatenbearbeitung**: Zitationsdatensatz-Metadaten ändern
- **Zusammenführen**: Duplizierte Referenzdatensätze zusammenführen (erstellt automatisch Umleitungen)
- **Umleiten**: Eine Referenz auf einen anderen kanonischen Datensatz zeigen lassen
- **Review**: Qualitäts-Review-Elemente für Zitations-Matching anzeigen
- **Deduplizierung**: Potenzielle Duplikat-Referenzen entdecken

### Referenzdatensatztypen

| Typ | Beschreibung |
|-----|-------------|
| **Gebunden** | Mit einem Objekt in der Zotero-Bibliothek verknüpft |
| **Extern** | Bekannte Literatur, die sich nicht in der aktuellen Zotero-Bibliothek befindet |
| **Ungelöst** | Aus Referenzen extrahiert, aber noch nicht identifiziert |

## Referenz-Matching-Pipeline

Referenz-Matching ist der Prozess der automatischen Herstellung von Assoziationen zwischen aus Papers extrahierten Referenzen und Objekten in der Zotero-Bibliothek. Das System verwendet ein **Zweistufenmodell**, um Leistung und Genauigkeit in Einklang zu bringen.

### Zweistufenmodell

#### Stufe 1: Leichtgewichtiger Sidecar-Refresh

Läuft bei regulären Operationen (z. B. nach Anwendung einer Zusammenfassung), scannt den Sidecar-Status, vergleicht Zitationsartefakt-Hashes und verarbeitet nur Referenzen, die sich geändert haben. **Führt keine fortgeschrittene Deduplizierung oder Indexerstellung aus**, sondern nur leichtgewichtige kanonische Zuweisung und Bindung.

- Auslöser: Nach Abschluss der Workflow-Ausführung und dem Schreiben der Artefakte oder über explizite Refresh-Operation
- Umfang: Inkrementell (nur geänderte Referenzen)
- Abgleich über `citeKey` oder den exakten normalisierten Titel und das Erscheinungsjahr.

#### Stufe 2: Fortgeschrittenes Zitations-Matching

Eine explizit ausgelöste Deep-Matching-Operation. Erstellt einen vollständigen Zitations-Match-Index und führt umfassende Matching- und Deduplizierungsalgorithmen aus.

- Starten Sie den erweiterten Referenzabgleich in der Workbench und bestätigen Sie den Lauf.
- Umfang: Vollständig
- Algorithmus: Multi-Strategie-Matching + Clustering-Deduplizierung

:::caution Leistungshinweis
Fortgeschrittenes Zitations-Matching, das Aktualisieren des Index und der Wiederaufbau des Zitationsgraphen sind rechenintensiv. Da Zotero eine Single-Host-Prozessarchitektur verwendet, können diese Operationen während der Ausführung zu kurzen UI-Rucklern führen. Bitte haben Sie Geduld. Dieses Problem soll in einer zukünftigen Architekturrefaktorisierung behoben werden.
:::

### Matching-Strategien

| Strategie | Match-Grundlage | Konfidenz | Beschreibung |
|-----------|-----------------|-----------|-------------|
| DOI-Matching | DOI-Kennung | Deterministisch | Exakter Match, automatisch akzeptiert |
| arXiv-Matching | arXiv-ID | Deterministisch | Exakter Match, automatisch akzeptiert |
| Titel-Ähnlichkeit | Fuzzy-Titel-Matching | Hoch / Mittel / Niedrig | Verwendet standardisierte Titel und Kompakttitel für Ähnlichkeitsberechnung |
| Autor + Jahr | Autorennamen und Erscheinungsjahr | Mittel / Niedrig | Kombiniert Autorennormalisierung und Jahrbereich für Matching |

Fortgeschrittenes Referenz-Matching kann außerdem DOI-, arXiv- und aus URLs abgeleitete Kennungen, `citeKey`, Kompakttitel, Titel-/Autor-/Jahr-Evidenz und kontrollierte Fuzzy-Vergleiche nutzen. Deterministische oder hochsichere Bindungstatsachen dürfen automatisch geschrieben werden. Niedrige, vorgeschlagene oder mehrdeutige Ergebnisse werden zu Review-Vorschlägen. Externe Fuzzy-Deduplizierung dient nur dem Review und kann keine Umleitungen automatisch erstellen.

Der leichtgewichtige Sidecar-Abgleich bleibt enger: Er bindet einen eindeutigen, exakt normalisierten `citeKey` oder ermittelt einen eindeutigen Datensatz über die exakte `normalized_title`-und-Jahr-Zuordnung. DOI-, arXiv- oder ISBN-Matching und die fortgeschrittene Deduplizierungspipeline gehören nicht zu diesem Schritt.

### Konfidenzniveaus

| Niveau | Beschreibung | Empfohlene Aktion |
|--------|-------------|-------------------|
| `deterministic` | Deterministischer Match | Automatisch akzeptieren |
| `high` | Hohe Konfidenz | Akzeptabel |
| `medium` | Mittlere Konfidenz | Überprüfung empfohlen |
| `low` | Niedrige Konfidenz | Erfordert Überprüfung |
| `review` | Erfordert menschliches Urteil | Muss überprüft werden |

### Clustering-Deduplizierung

Die fortgeschrittene Matching-Stufe führt eine Clustering-Deduplizierung auf kanonischen Referenzen durch. Der Algorithmus-Prozess:

1. Erstellen eines Deduplizierungsdatensatzes für jede kanonische Referenz (einschließlich Eignungsfilterung und bibliografischer Rauschanalyse)
2. Paarweiser Vergleich erzeugt Cluster-Kanten (Kennung-Exaktmatch, Titel-Kanonikmatch, Fuzzy-Titel-Match usw.)
3. Kanten werden zu Clustern und Unterclustern aggregiert
4. Zeichnet deterministische oder hochsichere Tatsachen auf und erstellt Review-Vorschläge für niedrige, vorgeschlagene oder mehrdeutige Fälle

Niedrig-konfidente Matches (zum Beispiel `contained_extension_risk`) lösen niemals automatische Umleitungen aus und erfordern Benutzerüberprüfung. Externe Fuzzy-Deduplizierung bleibt auf das Review beschränkt.

### Review-Oberfläche

Im [Review-Hub](#doc/synthesis%2Freview) können Sie Zitations-Match-Vorschläge anzeigen und verarbeiten und sie einzeln akzeptieren oder ablehnen.

## Vektorsuche {#vector-search}

**Vektorsuche** ist der Synthesis-Workbench-Tab für semantische Suche. Der entsprechende Konfigurationsbereich in den Einstellungen heißt **Vector Retrieval**, die Dienstkarte auf Home **Semantische Suche**. Alle drei Ansichten verwenden dieselbe Host-eigene Einbettungskonfiguration und denselben Veröffentlichungszustand des Index.

### Einbettungsdienst konfigurieren und testen

1. Öffnen Sie **Zotero → Einstellungen → Zotero Agents → Vector Retrieval** ([Einstellungen](#doc/preferences#vector-retrieval)). Aktivieren Sie **Enable vector retrieval**.
2. Fügen Sie eine Verbindung hinzu oder wählen Sie eine vorhandene aus. Geben Sie einen Namen an, der Endpunkt und Modell erkennen lässt.
3. Wählen Sie das Protokoll: OpenAI-kompatibel, Ollama, TEI, Cohere, Voyage oder Gemini.
4. Tragen Sie die Dienst-URL und die exakte Modell-ID ein. **Modelle suchen** kann vom Dienst angekündigte Modelle auflisten, ermittelt aber nicht die tatsächlichen Einbettungsdimensionen.
5. Konfigurieren Sie keine Authentifizierung, ein Bearer-Token oder einen benutzerdefinierten Header. Zugangsdaten werden getrennt und verschlüsselt gespeichert.
6. Setzen Sie unter **Advanced options** Dimensionen nur dann, wenn der Dienst eine explizite Ausgabegröße verlangt. Legen Sie bei Bedarf optionale Abfrage- und Dokumentpräfixe sowie die JSON-Parameter `common`, `query` und `document` fest.
7. Wählen Sie unter **Primär- und Ersatzverbindungen** die Hauptverbindung und fügen Sie Ersatzverbindungen in der gewünschten Reihenfolge hinzu.
8. Wählen Sie die Indexquellen: **Item metadata**, **Attachment full text**, **Analysis content** und bei Bedarf **Include topic sections**. Um nur Topics zu indexieren, entfernen Sie alle drei Paper-Quellen.
9. **Save** speichert den Entwurf ohne Netzwerkzugriff und ohne Indexarbeit. **Speichern und testen** führt die feste synthetische Abfrage-/Dokumentprüfung aus.

Ein erfolgreicher Test zeichnet Endpunkt, Authentifizierung, Modell, tatsächliche Dimensionen, Präfixe und wirksame Kodierungsoptionen auf. Ein fehlgeschlagener Test speichert die Konfiguration dennoch und markiert sie als gespeichert, aber ungeprüft. Änderungen an Endpunkt oder Zugangsdaten machen den vorherigen Test ungültig. Änderungen an Kodierungsoptionen verändern die Indexidentität und erfordern einen ausdrücklichen Neuaufbau.

### Index erstellen, veröffentlichen und warten

1. Öffnen Sie **Vektorsuche** über den Workbench-Tab oder folgen Sie der Home-Karte **Semantische Suche**.
2. Klappen Sie **Indexdetails und Wartung** auf. Vergleichen Sie vor der Auswahl einer Operation den veröffentlichten Umfang mit den ausstehenden Einstellungen.
3. Ist noch kein nutzbarer Index veröffentlicht, wählen Sie **Index erstellen**.
4. Sind aktive und ausstehende Identität sowie Umfang mit dem veröffentlichten Index kompatibel, wählen Sie **Index aktualisieren** für inkrementelle Arbeit.
5. Unterscheiden sich Identität oder Umfang oder hat sich eine wirksame Kodierungsoption geändert, wählen Sie **Index neu erstellen**.
6. Verwenden Sie während eines Laufs **Abbrechen**, wenn die Arbeit beendet werden muss. Benötigt eine Aufgabe eine Fortsetzung, wählen Sie **Fortsetzen**. Für eine fehlgeschlagene oder abgebrochene Aufgabe wählen Sie **Erneut versuchen**.
7. **Bereinigen / Kandidaten erneut versuchen** repariert Kandidatenzustand unabhängig von der Veröffentlichung.

Aufbau und Neuaufbau veröffentlichen Quellgruppe für Quellgruppe. Kompakte Metadaten- und Volltextgruppen werden mit ihren jeweiligen Vollständigkeitsprüfungen atomar veröffentlicht. Topic- und Analysegruppen verwenden dieselbe Quellgruppengrenze. Bei einem großen Index können frühe Gruppen bereits nutzbar sein, während die Veröffentlichung weiterer Gruppen über einen längeren Zeitraum läuft. Die Bereinigung läuft als unabhängiger Nachlauf nach der Veröffentlichung. Eine fehlgeschlagene letzte Wartung oder Bereinigung macht eine frühere nutzbare Veröffentlichung nicht allein ungültig. Abschluss, Abdeckungslücken, Fehler und ein separates Nachlaufproblem werden getrennt gemeldet.

### Index abfragen

1. Geben Sie unter **Vektorsuche → Semantische Suche** eine Frage oder einen Ausdruck ein.
2. Wählen Sie als Ziel **Publikationen** oder **Themen**.
3. Optional können Sie mit **Minimale Kosinusähnlichkeit** schwache Treffer herausfiltern.
4. Öffnen Sie einen Treffer in Zotero oder den betreffenden Topic-Abschnitt im Reader.

Das Vordergrundbudget einer Abfrage beträgt fünf Minuten einschließlich der Aufnahme in die gemeinsame Einbettungswarteschlange. Innerhalb dieses Limits stehen 90 Sekunden für die Abfragekodierung, 30 Sekunden für exaktes Scoring und 30 Sekunden für Quellprüfung zur Verfügung. Eine abgelaufene Phase bewahrt geprüfte Treffer und meldet eine verringerte Abdeckung. **Indexinhalt** filtert vor der Seitenanzeige nach Bibliothek, Quellentyp und Status. Beim Aufklappen einer Zeile werden navigierbare Fragmentbereiche nur für Quellen angezeigt, deren aktueller Inhalt noch gegen den veröffentlichten Index geprüft werden konnte.

## Zitationsgraph

Der Zitationsgraph visualisiert die Papers in der Bibliothek und ihre Referenzen als Netzwerkgraph. Die Graphdaten werden als SQLite-Projektion erstellt und können ein gewisses Maß an Datenveraltetheit tolerieren (kein Echtzeit-Spiegelbild).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/citation-graph.webp" alt="Synthesis Citation Graph" title="Synthesis Citation Graph" loading="lazy" /><figcaption>Synthesis Citation Graph</figcaption></figure>

### Knotentypen

| Knoten | Farbe | Beschreibung |
|--------|-------|-------------|
| `library_paper` | Blau | Papers, die sich bereits in der Zotero-Bibliothek befinden |
| `external_reference` | Grün | Bekannte Referenzen, die sich nicht in der Bibliothek befinden |
| `unresolved_reference` | Grau | Extrahierte, aber nicht identifizierte Referenzen |

### Kanteninformationen

Jede Zitationskante enthält:

- **mention_count**: Anzahl der Zitierungen
- **primary_role**: Primäre Zitationsrolle (z. B. Hintergrund, Vergleich, Unterstützung, Kontrast)
- **aux_roles**: Liste der Hilfsrollen
- **role_evidence**: Grundlage für die Rollenbestimmung

### Graph-Metriken

Der Zitationsgraph kann verschiedene Metriken berechnen, um Kernpapers und einflussreiche Werke zu identifizieren:

| Metrik | Beschreibung |
|--------|-------------|
| **Zitationsanzahl** | Gesamtanzahl der Zitierungen eines Papers |
| **PageRank** | Knoten-Wichtigkeitsscore basierend auf der Graphstruktur |
| **Foundation Score** | Grad, in dem es als Grundlagenwerk im Feld dient |
| **Frontier Score** | Grad, in dem es Grenzarbeit repräsentiert |

### Visualisierungs-Layouts

| Layout | Beschreibung | Anwendungsfall |
|--------|-------------|----------------|
| **Force (Force-Directed)** | ForceAtlas2-Layout (Rust) | Gesamtstruktur erkunden |
| **Radial** | Um einen ausgewählten Knoten expandieren | Zitationsnetzwerk eines Papers analysieren |
| **Components** | Nach verbundenen Komponenten gruppieren | Unabhängige Zitationscluster entdecken |

### Interaktive Operationen

- **Zoom / Pan**: Den Graphen frei durchsuchen
- **Hover**: Knotenbeschriftungen und Grundinformationen anzeigen
- **Klick auf Knoten**: Das entsprechende Paper-Objekt in Zotero öffnen
- **Filter**: Angezeigte Zitationen nach Rolle, Thema oder Knotentyp filtern
- **Low-Signal-Zitationen umschalten**: Kanten mit niedriger Zitationsanzahl ein-/ausblenden
- **Tiefenregler**: Die Expansionstiefe des Zitationsnetzwerks steuern

### Themenfilterung

Sie können den Zitationsgraphen nach Thema filtern, um nur Papers und Zitationsbeziehungen anzuzeigen, die mit bestimmten Themen zusammenhängen. Themenbereiche werden im Graphen mit verschiedenen Farben und Gruppierungen angezeigt.

## Nächste Schritte

- [Review-Zentrale](#doc/synthesis%2Freview) – Zitations-Match- und Deduplizierungsvorschläge prüfen
- [Themensynthese erstellen](#doc/synthesis%2Ftopic-synthesis) – Themenanalysen basierend auf Zitationsnetzwerken erstellen
- [Home-Dashboard](#doc/synthesis%2Fhome) – Bibliothekseinblick-Metriken anzeigen
- [Einstellungen](#doc/preferences#vector-retrieval) – Vector Retrieval und Indexquellen konfigurieren
