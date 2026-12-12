# Literature Analysis

## Zweck

Literaturzusammenfassungen, Referenzlisten, Zitationsanalyseberichte und Paper-Bewertungen aus PDF- oder Markdown-Anhängen erstellen.

**Literature Analysis ist der Grundpfeiler des agentischen Literaturmanagements** — jeder importierte Artikel sollte durch diesen Workflow verarbeitet werden. Er schafft eine strukturierte Wissensgrundlage für jeden Artikel, und alle erweiterten Funktionen wie Zitationsgraphen und Topic Synthesis hängen von den Ausgaben dieses Workflows ab.

Dieser Workflow führt den Skill `literature-analysis` über ein konfiguriertes Skill-Runner- oder ACP-Backend aus, um akademische Artikel strukturiert zu analysieren.

:::tip Best Practices
- **Zuerst Markdown extrahieren**: Vor dem Ausführen von Literature Analysis wird empfohlen, [MinerU](#doc/workflows%2Fmineru) zu verwenden, um PDF zuerst in Markdown umzuwandeln. Das ursprüngliche Markdown verbessert das KI-Verständnis der Papierstruktur erheblich.
- **Zuerst das Tag-Vokabular initialisieren**: Es wird empfohlen, [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) auszuführen, um ein kontrolliertes Tag-Vokabular vor der ersten Literature Analysis zu initialisieren. Dadurch kann die automatische Tag-Regulierung in der Analysepipeline maximale Wirksamkeit erzielen.
:::

## Anwendungsfälle

- Schnell eine Zusammenfassung der Kerninhalte beim Lesen eines neuen Artikels erhalten
- Die vollständige Referenzliste eines Artikels sammeln
- Zitationskontext und Zitationsabsicht eines Artikels analysieren

## Eingabebedingungen

| Bedingungstyp | Beschreibung |
|---------|------|
| Eingabeeinheit | Anhang |
| Akzeptierte Typen | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| Pro übergeordnetem Eintrag | Höchstens 1 Anhang |
| Quellenauswahl | Bei gemeinsamer Auswahl hat der übergeordnete Eintrag Vorrang vor den zusätzlich gewählten Anhängen. Markdown wird gegenüber PDF bevorzugt. Dateien werden nach dem frühesten `createdAt` und anschließend nach einem stabilen Dateinamen sortiert; Markdown, dessen Basename dem des frühesten PDF entspricht, wird vor anderem Markdown bevorzugt. Pro übergeordnetem Eintrag wird eine Quelle verarbeitet. |

### Auslösemethoden

- Direkt einen PDF- oder Markdown-Anhang auswählen, wenn die genaue Quelle wichtig ist
- Den übergeordneten Eintrag auswählen, um die oben beschriebene deterministische Quellenauswahl anzuwenden; pro übergeordnetem Eintrag wird eine Quelle verarbeitet

## Ausführungsablauf

```
1. Anfrage erstellen
   └── Quelldatei zum ausgewählten Skill-Runner- oder ACP-Backend hochladen
       └── skill_id: "literature-analysis" aufrufen

2. Backend-Verarbeitung
   └── Dokumentinhalt parsen
       └── Vier Ausgaben erstellen:
           ├── digest.md          (Literatur-Zusammenfassung)
           ├── references.json    (Referenzliste)
           ├── citation_analysis.json (Zitationsanalyse)
           └── literature_score.json (Paper-Bewertung)

3. Ergebnisse zurückgeben
   └── Bundle (zip) herunterladen
       └── Enthält result.json und artifacts/
```

### Ausführungsmodus

Vollautomatisch, keine Benutzereingriffe erforderlich. Einfach absenden und auf den Abschluss warten.

### Überspringen und erneut ausführen

- Wenn alle vier gültigen Artefakte vorliegen, wird der Workflow übersprungen.
- Wenn Zusammenfassung, Referenzen und Zitationsanalyse vorliegen, die Bewertung aber fehlt oder ungültig ist, wird nur die Bewertung neu erzeugt. Die ersten drei Notizen bleiben unverändert und Tag Regulator läuft nicht.
- Wenn eines der ersten drei Artefakte fehlt, läuft die vollständige Analyse.

### Ausführungskonfiguration

- `execution.mode`: `auto` — Automatische Ausführung, keine Benutzereingriffe erforderlich
- `skillrunner_mode`: `auto` — Nicht-interaktiver Modus

## Geschätzte Dauer

| Szenario | Geschätzte Zeit |
|------|---------|
| Standard-Referenzformat | 6-10 Minuten |
| Nicht-Standard-Referenzformat | 12-18 Minuten |

Die Dauer hängt hauptsächlich davon ab, ob das Referenzformat standardisiert ist — je normierter das Format (z. B. Zitationen aus ScienceDirect, IEEE und anderen führenden Fachzeitschriften), desto schneller ist die KI-Parsung. Die Artikellänge hat einen relativ geringeren Einfluss.

## Ausgaben

Nach einem vollständigen Lauf werden **4 Zotero-Notizen** unter dem übergeordneten Eintrag erstellt oder aktualisiert:

### 1. Zusammenfassungs-Notiz

- Typ: `data-zs-note-kind="digest"`
- Inhalt: HTML-gerenderte Literatur-Zusammenfassung, die Forschungshintergrund, Methoden, Ergebnisse und Schlussfolgerungen abdeckt

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_digest.webp" alt="Literature Analysis Zusammenfassungs-Notiz" title="Literature Analysis Zusammenfassungs-Notiz" loading="lazy" /><figcaption>Literature Analysis Zusammenfassungs-Notiz</figcaption></figure>

:::info Über den Notizinhalt
Der in der Notiz angezeigte Inhalt wird aus Backend-Daten **gerendert**. Das direkte Ändern des Notizinhalts in Zotero ändert **nicht** die tatsächlichen Backend-Daten. Um Analyseergebnisse zu bearbeiten, verwenden Sie die Funktion [Export/Import Notes](#doc/workflows%2Fexport-import-notes) zum Exportieren, Ändern und anschließenden Reimportieren.
:::

### 2. Referenzen-Notiz

- Typ: `data-zs-note-kind="references"`
- Inhalt: Referenzen-HTML-Tabelle (#, Jahr, Titel, Autoren, Quelle, Locator)

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_references.webp" alt="Literature Analysis Referenzen-Notiz" title="Literature Analysis Referenzen-Notiz" loading="lazy" /><figcaption>Literature Analysis Referenzen-Notiz</figcaption></figure>

### 3. Zitationsanalyse-Notiz

- Typ: `data-zs-note-kind="citation-analysis"`
- Inhalt: Zitationsanalysebericht einschließlich Zitationskontext und Zitationsabsicht-Klassifikation

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_citation-analysis.webp" alt="Literature Analysis Zitationsanalyse-Notiz" title="Literature Analysis Zitationsanalyse-Notiz" loading="lazy" /><figcaption>Literature Analysis Zitationsanalyse-Notiz</figcaption></figure>

### 4. Paper-Bewertungs-Notiz

- Typ: `data-zs-note-kind="literature-score"`
- Inhalt: Gesamtpunktzahl, Fünf-Sterne-Bewertung, Konfidenz, konfidenzangepasste Punktzahl und Bewertungsdimensionen; bei verfügbarer Bildfunktion wird ein Radar-Diagramm eingebettet
- Aktualisierungsstrategie: Ein vollständiger Lauf aktualisiert die Notiz mit demselben Namen; der Modus nur für die Bewertung repariert diese Notiz, ohne die ersten drei zu überschreiben

## Parameter

| Parameter | Typ | Beschreibung | Standard |
|------|------|------|--------|
| `language` | string | Ausgabesprache | `zh-CN` |
| `auto_tag_regulator` | boolean | Ob nach der Literature Analysis automatisch [Tag Regulator](#doc/workflows%2Ftag-regulator) kaskadiert werden soll. **Aktivierung empfohlen** | `true` |
| `auto_tag_infer_tag` | boolean | Ob bei der kaskadierten Tag-Regulierung die KI neue Tags inferieren soll (nur sichtbar, wenn `auto_tag_regulator` aktiviert ist) | `true` |

Verfügbare Werte für `language`: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. Benutzerdefinierte Eingabe wird ebenfalls unterstützt.

## Modell-Empfehlung

🔴 Modelle mit **starkem Textverständnis** werden empfohlen. Wenn das Backend Subagent-Delegation unterstützt (z. B. Claude Code, Codex), können die Analysephasen parallel verarbeitet werden, was die Gesamtzeit erheblich verkürzt.

## Abhängigkeiten

- **Backend**: Skill-Runner oder ACP; im Workflow-Ausführungsdialog auswählen
- **Skill**: Der Skill `literature-analysis` muss für das ausgewählte Backend verfügbar sein

## Verwandte Workflows

- [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) — Ein kontrolliertes Tag-Vokabular vor der ersten Analyse initialisieren
- [MinerU](#doc/workflows%2Fmineru) — PDF zuerst in Markdown umwandeln für beste Analysequalität
- [Interactive Literature Explainer](#doc/workflows%2Fliterature-explainer) — Dialog mit KI für tiefes Literaturverständnis
- [Export/Import Notes](#doc/workflows%2Fexport-import-notes) — Analyse-Artefakte exportieren oder zwischen Zotero-Instanzen migrieren
- [Tag Regulator](#doc/workflows%2Ftag-regulator) — Tag-Regulierung unabhängig ausführen (Literature Analysis kann automatisch kaskadieren)
