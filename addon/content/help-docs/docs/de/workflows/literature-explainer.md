# Interactive Literature Explainer

## Zweck

Stellen Sie Fragen zum Artikel und bitten Sie bei Bedarf um eine Lernnotiz zu den besprochenen Punkten.

:::tip Belege prüfen
Antworten werden anhand von Quellenbelegen geprüft. Zitate und Unsicherheitsmarkierungen ermöglichen es Ihnen, die Grundlage zu prüfen und selbst zu entscheiden, worauf Sie sich stützen.
:::

## Anwendungsfälle

- Beim Lesen eines Artikels auf Begriffe oder Terminologie stoßen, die Sie nicht verstehen
- Tiefer in einen bestimmten Teil des Artikels eintauchen (Methoden, Experimente, Herleitungen)
- Mit der KI zusammen die Argumentationskette und die Beiträge des Artikels nachvollziehen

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
       └── skill_id: "literature-explainer" aufrufen

2. Backend-Verarbeitung
   └── Interaktiven Modus starten
       └── Dashboard-Chatpanel öffnen

3. Benutzerinteraktion
   └── Im Task-Dashboard mit der KI kommunizieren
       └── Nachrichten senden, Antworten ansehen

4. Gespräch beenden
   └── Teilen Sie dem Agenten mit, wann Sie das Gespräch beenden möchten.
```

### Interaktionsablauf

1. Nach dem Start des Workflows öffnet das Task-Dashboard automatisch das Chatpanel
2. Geben Sie Fragen oder Anweisungen in die Chat-Eingabe ein
3. KI-Antworten werden in Echtzeit im Panel angezeigt
4. Bitten Sie im Gespräch um eine Lernnotiz, wenn Sie die Ergebnisse festhalten möchten.
5. Teilen Sie dem Agenten mit, wann Sie das Gespräch beenden möchten.

## Geschätzte Dauer

Abhängig von der Anzahl der Gesprächsrunden. Das Laden der Literatur und die Initialisierung dauern etwa 1-2 Minuten, danach läuft das Gespräch in Echtzeit.

## Modell-Empfehlung

🟡 Modelle mit **Web-Suchfähigkeit** werden empfohlen. Der Literature Explainer verfügt über einen integrierten Evidenz-Verifizierungsmechanismus — wenn das Modell das Web durchsuchen kann, um Zitate und Fakten im Artikel zu überprüfen, verbessert sich die Verifizierungsqualität erheblich. Wenn kein Webzugang verfügbar ist, ist die Verifizierungsfunktion stark eingeschränkt, aber Schlussfolgerungen und Fragen und Antworten basierend auf dem Literaturinhalt sind weiterhin möglich.

## Ausgaben

Liefert der abgeschlossene Lauf eine Lernnotiz, speichert Zotero sie als neue Notiz unter dem übergeordneten Eintrag.

- Typ: `data-zs-note-kind="conversation"`
- Inhalt: Fragen-und-Antworten-Verlauf (HTML-Format), der als Lernnotizen aufbewahrt werden kann

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Literature Explainer Lernnotiz" title="Literature Explainer Lernnotiz" loading="lazy" /><figcaption>Literature Explainer Lernnotiz</figcaption></figure>

## Parameter

| Parameter | Typ | Beschreibung | Standard |
|------|------|------|--------|
| `language` | string | Gesprächssprache | `zh-CN` |

Verfügbare Werte: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. Benutzerdefinierte Eingabe wird ebenfalls unterstützt.

## Abhängigkeiten

- **Backend**: Skill-Runner oder ACP; im Workflow-Ausführungsdialog auswählen
- **Skill**: Der Skill `literature-explainer` muss für das ausgewählte Backend verfügbar sein

## Verwandte Workflows

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — Automatisch Literatur-Zusammenfassungen erstellen (empfohlen, zuerst auszuführen)
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — Eine strukturierte Deep-Reading-Ansicht erstellen
