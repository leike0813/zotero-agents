<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub-Release" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <strong>Deutsch</strong> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Dokumentation</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Repository-Historie:** Zotero Agents hieß früher **Zotero Skills**. Das alte Repository bleibt unter https://github.com/leike0813/Zotero-Skills für historische Releases und Migrationsaufzeichnungen erhalten.

---

<p align="center">
  <strong>Ihre Zotero-Bibliothek, angetrieben von KI-Agenten.</strong><br/>
  <sub>Machen Sie Literatursuche, Lesen, Kuration, Synthese und Schreibvorbereitung zu prüfbarer, wiederverwendbarer Forschungserkenntnis.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Schnellstart-4_Schritte-2ea44f?style=for-the-badge" alt="Schnellstart" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Herunterladen-Neuestes_Release-0366d6?style=for-the-badge" alt="Herunterladen" />
  </a>
</p>

---

Zotero Agents bringt KI-Agenten direkt in Zotero und macht daraus eine durchgängige Arbeitsumgebung für die Forschung. Aufsätze bleiben keine zusammenhanglosen PDFs mehr: Jeder Lesedurchgang, jeder Zitationstreffer, jede Tag-Entscheidung und jede Themenprüfung sammelt sich in Ihrer Bibliothek als strukturierte, überprüfbare Evidenz.

Die wissenschaftliche Beurteilung bleibt bei Ihnen, während die Agenten die Schwerarbeit übernehmen. Führen Sie die **Literaturanalyse** aus, um in einem Durchgang einen strukturierten Digest, eine Referenztabelle, eine Zitationsanalyse und eine Literaturbewertung zu erzeugen; nutzen Sie **Literatursuche und -import**, um Kandidaten zu entdecken, zu filtern und nach Ihrer Freigabe hinzuzufügen; normalisieren Sie Tags und reparieren Sie bibliografische Metadaten anhand der Bibliotheksregeln; öffnen Sie das **Vertiefende Lesen** für interaktive HTML-Leseansichten; und führen Sie **Themenplaner** plus **Themensynthese** aus, um Grundlagenarbeiten, konkurrierende Methoden und offene Lücken in strukturierte Berichte und Präsentationsfolien zu überführen.

Vier Teilsysteme treiben das Plugin an:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Einklinkbare Workflows** | **Assistenten-Sidebar & Workspace** | **Synthesis Workbench** | **Host Bridge-Ökosystem** |
| Entkoppelte Workflow-Pakete, unabhängig vom Plugin-Grundgerüst installiert, mit Unterstützung für den integrierten Agenten, ACP, Skill-Runner, HTTP und lokale Schritte | Chatten Sie über den integrierten Agenten oder ACP mit Agenten über den Live-Bibliothekskontext, überwachen Sie Skill-Ausführungen, wechseln Sie gruppierte Modelle und genehmigen Sie Schreibaktionen | Rust-basiertes natives Sidecar für Zitationsgraphen, kanonische Referenzen, Konzepte, Tags, Themenberichte/-folien und optionale Vektorsuche | `zotero-bridge` CLI, MCP-Server, gebündelte Library Agent-Skills und Hermes Librarian-Profil für externe Automatisierung |

---

## Schnellnavigation

| Ich möchte… | Hier starten |
| --- | --- |
| Installieren und meinen ersten Workflow ausführen | → [Schnellstart in 4 Schritten](#schnellstart-in-4-schritten) |
| Aufsätze verarbeiten (Digests, Bewertungen, Übersetzung, vertiefendes Lesen) | → [Kernworkflows](#kernworkflows) · [Vollständiger offizieller Workflow-Katalog](#vollständiger-offizieller-workflow-katalog) |
| Zitationsgraphen, Konzepte, Vektorsuche und Themenprüfungen aufbauen | → [Synthesis Workbench](#synthesis-workbench) |
| Mit Agenten über meine Bibliothek in Zotero chatten | → [Assistenten-Workspace & Sidebar](#assistenten-workspace--sidebar) |
| Externe Agenten anbinden (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP & externe Agenten](#host-bridge-mcp--externe-agenten) |
| Agent-Engines und Token-Kosten vergleichen | → [KI-Engines & Kosten](#ki-engines--kosten) |
| Die Architektur verstehen oder beitragen | → [Architekturübersicht](#architekturübersicht) · [Entwicklerdokumentation](#entwicklerdokumentation) |
| Das vollständige Benutzerhandbuch lesen (9 Sprachen) | → [Dokumentationswebsite](https://leike0813.github.io/zotero-agents/) |

---

## Installation und Systemanforderungen

### Systemanforderungen

- [Zotero 7, 9 oder 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Integrierter Agent (empfohlen)**: ChatGPT-Tarif oder API-Schlüssel eines Modelldiensts direkt in Zotero nutzen; weder lokale Agent-CLI noch separater Backend-Dienst erforderlich
- **ACP-Backend (optional)**: Ein lokal installiertes ACP-kompatibles Agent-CLI oder Node.js/npm für per `npx` gestartete Voreinstellungen
- **Skill-Runner-Backend (optional)**: Eine laufende [Skill-Runner](https://github.com/leike0813/Skill-Runner)-Instanz (Docker empfohlen)
- **MinerU-PDF-Parsing (optional)**: Ein [MinerU](https://mineru.net)-API-Token (oder ein selbst gehosteter kompatibler HTTP-Endpunkt)

> **Unterstützte Zotero-Versionen:** Das Produktionsmanifest zielt auf Zotero 7 bis 10. Automatisierte Prüfungen auf realen Hosts verifizieren festgelegte repräsentative Releases — **7.0.32**, **9.0.6** und **10.0.1** — unter Windows x64 und Linux x64. macOS Intel und Apple Silicon durchlaufen formale XPI-Smoke-Tests für Zotero 10 als nicht blockierende Evidenz. Die Prüfungen zu den repräsentativen Versionen verifizieren genau diese Builds und nicht jede historische Patch-Version.
>
> Das Entwicklungsmanifest erlaubt auch Zotero 11. Der Test mit 11.0.1 steht noch aus. Das veröffentlichte Plugin und die offiziellen Workflows erfordern weiterhin Zotero 10 oder älter.

### Backend-Typen

| Backend-Typ | Empfehlung | Anwendungsfall | Einrichtung |
| --- | --- | --- | --- |
| **Integrierter Agent** | 🥇 Erste Wahl | ChatGPT-Tarif oder API-Schlüssel eines Modelldiensts in Zotero verbinden und ohne lokale CLI für Chat und kompatible Workflows nutzen | Einstellungen → Zotero Agents → **Einstellungen des integrierten Agenten öffnen** (oder Backend Manager → Built-in Agent) |
| **ACP** | Externe Option | Direkte Verbindung zu lokalen Agent-CLIs über **38 integrierte Voreinstellungen** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor usw.), mit optionalem `npx`-verwaltetem Cache und isolierten Umgebungen | Backend Manager → ACP → **ACP-Profil aus Voreinstellung hinzufügen** |
| **Skill-Runner (Docker)** | Dauerhafte externe Option | Dauerhaft laufender Hintergrunddienst, entkoppelt vom Lebenszyklus von Zotero; unterstützt LAN-Freigabe | Bereitstellung über Docker Compose, dann Base URL im Backend Manager eintragen |
| **Skill-Runner (lokal per Ein-Klick)** | Lokale Rückfalloption | Startet und stoppt mit Zotero; das Schließen von Zotero beendet laufende Aufträge | Ein-Klick-Bereitstellung in den Einstellungen |

> Der integrierte Agent nutzt Ihren ChatGPT-Tarif bzw. API-Schlüssel; es gelten die Nutzungsregeln des jeweiligen Anbieters. Zwei weitere Backend-Typen benötigen minimalen oder gar keinen Einrichtungsaufwand: **Generic HTTP** (wird von HTTP-API-Workflows wie **MinerU** genutzt, mit integrierter Voreinstellung `MinerU Official`) und **Pass-Through** (reine lokale Vorgänge wie Notiz-Export/-Import, Bundle-Transfer und Tag-Prüfung).

---

## Schnellstart in 4 Schritten

### 1️⃣ Plugin installieren

Laden Sie die `.xpi`-Datei von den [Releases](https://github.com/leike0813/zotero-agents/releases) herunter → Zotero `Werkzeuge` → `Add-ons` → ⚙️ → `Add-on aus Datei installieren…` → Zotero neu starten.

### 2️⃣ Offizielle Workflow-Pakete installieren

Das Plugin wird als Ausführungshülle ohne fest verdrahtete Fachlogik ausgeliefert. Installieren Sie das offizielle Inhalts-Paket direkt nach der Einrichtung:

- Rechtsklick auf einen beliebigen Eintrag in Zotero → `Zotero Agents` → **Installieren Sie das offizielle Workflow-Paket**
- Oder jederzeit installieren/aktualisieren unter `Zotero → Einstellungen → Zotero Agents`

Offizielle Pakete werden unabhängig über drei Release-Kanäle verteilt (`stable` / `beta` / `dev`), und das Plugin prüft beim Start automatisch auf Paketaktualisierungen.

### 3️⃣ Backend konfigurieren

**Option A — Integrierter Agent (empfohlen)**

Öffnen Sie `Zotero → Einstellungen → Zotero Agents` → **Einstellungen des integrierten Agenten öffnen** (oder `Werkzeuge → Backend Manager → Built-in Agent`). Wählen Sie **ChatGPT-Tarif verwenden** und schließen Sie Anmeldung sowie Tarifbestätigung im Browser ab, oder wählen Sie **API-Schlüssel eines Modelldiensts verwenden**, den Dienst aus und speichern Sie den API-Schlüssel. Fügen Sie bei Bedarf ein Modell hinzu, wählen Sie das Standardmodell für Unterhaltungen und Skill Runs und schließen Sie die Einstellungen. Eine lokale Agent-CLI ist nicht erforderlich.

**Option B — Externen ACP-Agent verbinden**

Öffnen Sie `Werkzeuge` → `Backend Manager` → Tab **ACP** → **ACP-Profil aus Voreinstellung hinzufügen** → wählen Sie Ihren Agenten (zum Beispiel OpenCode, Codex, Claude Code, Gemini CLI oder Kilo Code) → schalten Sie bei Bedarf `Use npx` oder `Isolated environment` um → **Speichern**.

**Option C — MinerU für PDF → Markdown konfigurieren (optional, empfohlen)**

Registrieren Sie sich unter [mineru.net](https://mineru.net), um ein API-Token zu erhalten → `Werkzeuge` → `Backend Manager` → Tab **Generic HTTP** → **Generic HTTP-Profil aus Voreinstellung hinzufügen** → `MinerU Official` auswählen → Token einfügen → **Speichern**.

**Option D — Docker Skill-Runner (für dauerhafte Hintergrundausführung)**

Folgen Sie der [Anleitung zur dauerhaften Docker-Bereitstellung](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment) und tragen Sie anschließend die Base URL der Instanz im Tab **SkillRunner** des Backend Managers ein.

### 4️⃣ Erste Unterhaltung und ersten Workflow starten

Öffnen Sie die Seitenleiste über die Symbolleiste oder `Werkzeuge → Sidebar öffnen`, bleiben Sie in **Unterhaltungen** und fragen Sie **Zotero Agent** nach dem aktuellen Eintrag oder Ihrer Bibliothek. Wenn kein nutzbares Modell eingerichtet ist, klicken Sie auf **Konfigurieren**, um die Einstellungen des integrierten Agenten zu öffnen.

Klicken Sie anschließend mit der rechten Maustaste auf ein Paper (oder seinen Markdown-Anhang) → `Zotero Agents` → **Literaturanalyse**. Prüfen Sie vor dem Absenden Backend und Modell in den Workflow-Einstellungen. Wurde kein Backend ausdrücklich gewählt, bevorzugen Workflows mit Unterstützung für den integrierten Agenten ihn, sofern ein nutzbares Modell vorhanden ist; gespeicherte oder ausdrücklich gewählte externe Backends bleiben verfügbar. Ist kein nutzbares Modell vorhanden, öffnen Sie die Einstellungen direkt aus dem Workflow und kehren Sie zurück, ohne Ihren Entwurf zu verlieren. Nach Abschluss erscheinen vier strukturierte Notizen unter dem Eintrag: **Digest**, **Referenzen**, **Zitationsanalyse** und **Literaturbewertung**.

> Vollständige Einführung: [Erste Schritte](https://leike0813.github.io/zotero-agents/getting-started).

---

## Kernworkflows

Alltägliche Workflows, ausgelöst über das Zotero-Kontextmenü oder das Dashboard:

| Workflow | Was er bewirkt | Auslöser |
| --- | --- | --- |
| **Literaturanalyse** ⭐ | Erzeugt die Notizen **Digest**, **Referenzen**, **Zitationsanalyse** und **Literaturbewertung**; kann in die Tag-Regulierung übergehen | Rechtsklick auf Aufsatz / `.md` → `Literaturanalyse` |
| **Literatur-Erklärer** | Mehrstufige Fragen und Antworten zum Aufsatz auf Basis von Quellenevidenz, mit Inline-Zitationen und expliziten Unsicherheitsmarkierungen; speichert auf Wunsch Lernnotizen | Rechtsklick auf Aufsatz → `Literatur-Erklärer` |
| **Vertiefendes Lesen von Literatur** | Erzeugt ein eigenständiges interaktives HTML-Dokument zum genauen Lesen mit Abschnittsanalyse, Konzepten, Zitationen und optionaler Anreicherung aus der Bibliothek | Rechtsklick auf Aufsatz → `Vertiefendes Lesen` |
| **Literaturübersetzung** | Übersetzt wissenschaftliche Aufsätze mit Glossarsteuerung und Qualitätsprüfungen unter Beibehaltung der Struktur | Rechtsklick auf Aufsatz → `Literaturübersetzung` |
| **Literaturmetadaten kuratieren** | Prüft und repariert bibliografische Metadaten anhand von Identifikatoren und wissenschaftlicher Suchevidenz | Rechtsklick auf Eintrag → `Literaturmetadaten kuratieren` |
| **Literatursuche und -import** | Durchsucht wissenschaftliche Quellen, filtert Kandidaten mit Ihrer Prüfung und übernimmt freigegebene Aufsätze in Zotero | Dashboard → `Literatursuche und -import` |
| **Tag-Initialisierung / Tag-Regulator / Tag-Prüfung** | Baut ein kontrolliertes Tag-Vokabular auf, leitet Tags pro Eintrag ab bzw. normalisiert sie und prüft bibliotheksweit die Einhaltung des Vokabulars | Dashboard / Rechtsklick auf Eintrag |
| **Themenplaner & Themensynthese** | Plant Bibliotheksthemen inkrementell, führt die dreistufige Synthese-Pipeline aus (Vorbereitung → Kernanalyse → Finalisierung) und aktualisiert Themen, wenn sich Aufsätze ändern | Dashboard → `Themenplaner` / `Erstellen` oder `Themensynthese aktualisieren` |
| **Literaturrahmen des Manuskripts & Forschungspaket** | Erzeugt LaTeX-Entwürfe für Einleitung / verwandte Arbeiten oder exportiert ein portables Forschungspaket aus Berichten, Quellen und Evidenz | Dashboard → `Literaturrahmen des Manuskripts` / `Forschungspaket exportieren` |
| **MinerU-PDF-Parsing** | Konvertiert PDF-Anhänge in strukturiertes Markdown + extrahierte Bilder | Rechtsklick auf PDF → `MinerU` |
| **Notiz- und Literatur-Bundle-Transfer** | Exportiert/importiert bearbeitbare Markdown-Notizen oder verschiebt komplette übergeordnete Einträge, Anhänge, Notizen und Nutzdaten per ZIP zwischen Zotero-Instanzen | Rechtsklick auf Einträge / Workflow-Menü |

> **Zu erzeugten Notizen:** Die Notizen der Literaturanalyse werden aus strukturierten Nutzdaten gerendert, die neben dem Eintrag gespeichert sind. Das direkte Bearbeiten des Notiz-HTML aktualisiert die zugrunde liegenden Nutzdaten nicht — verwenden Sie **Notizen exportieren** → Markdown bearbeiten → **Notizen importieren**, um beides synchron zu halten.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Digest-Notiz" width="100%" /><br/><sub>Digest — Zusammenfassung des Aufsatzes</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="Referenznotiz" width="100%" /><br/><sub>Referenzen — Literaturverzeichnis</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Zitationsanalyse-Notiz" width="100%" /><br/><sub>Zitationsanalyse — Zitationserkenntnisse</sub></td>
</tr>
</table>
</p>

---

## Empfohlener Forschungsablauf

Um von rohen PDFs zu einer strukturierten Übersicht zu gelangen, führen Sie die Schritte der Reihe nach aus:

### 1. Kontrolliertes Vokabular definieren

Beginnen Sie mit der **Tag-Initialisierung**, damit nachfolgende Analyseläufe Aufsätze auf eine konsistente Taxonomie abbilden:

```text
Dashboard → Tag-Initialisierung → Kontrolliertes Tag-Vokabular für Ihre Domäne im Dialog mit dem Agenten definieren
```

### 2. Literatur aufnehmen, bereinigen und analysieren

Die **Literaturanalyse** erzeugt die strukturierten Artefakte, die jede nachgelagerte Synthesefunktion speisen:

```text
PDFs hinzufügen (oder per Literatursuche und -import im Batch entdecken)
  → Rechtsklick auf Einträge → Literaturmetadaten kuratieren (optionale Metadatenbereinigung)
  → Rechtsklick auf PDF → MinerU (PDF → Markdown für beste Extraktionsqualität)
  → Rechtsklick auf Aufsatz → Literaturanalyse
     ├── Digest + Referenzen + Zitationsanalyse + Literaturbewertung
     └── Tag-Regulator läuft automatisch, wenn aktiviert
```

### 3. Zitationen auflösen und den Zitationsgraphen aufbauen

Sobald ein Stapel von Aufsätzen analysiert wurde:

```text
Synthesis Workbench → Index
  → Referenz-Sidecar aktualisieren & Erweitertes Matching ausführen (Zitations-Deduplizierung)
  → Überprüfung öffnen, um unsichere Treffer freizugeben oder abzulehnen, dann Entscheidungen anwenden
  → Graph öffnen, um Zitationsnetzwerk, PageRank und Frontier-Werte zu inspizieren
```

### 4. Themen planen und synthetisieren

Ordnen Sie Ihr analysiertes Korpus in Themen und erzeugen Sie tiefgehende Syntheseberichte:

```text
Dashboard → Themenplaner (optional: Bibliothek in geplante Themen & Topic-Graph-Beziehungen clustern)
  → Dashboard → Themensynthese erstellen (oder Themensynthese aktualisieren, wenn neue Aufsätze eintreffen)
  → Agent führt Vorbereitung → Kernanalyse → Finalisierung aus
  → Synthesis Workbench öffnen → Themen → Reader / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Themensynthese — Übersichtsseite" width="640" />
</p>

### 5. Forschungsoutputs entwerfen oder paketieren

```text
Analysierte Aufsätze & Themen auswählen
  → Dashboard → Literaturrahmen des Manuskripts → LaTeX-Entwürfe für Einleitung & verwandte Arbeiten erzeugen
  → Oder Forschungspaket exportieren → ein eigenständiges Paket aus Berichten, Metadaten und Quellenevidenz exportieren
```

### Weitere Szenarien

<details>
<summary><b>Tiefe Fragen zu einem Aufsatz stellen — Literatur-Erklärer</b></summary>

Rechtsklick auf einen Aufsatz → `Literatur-Erklärer`. Die Sidebar öffnet eine interaktive Sitzung, deren Antworten auf Quellenevidenz mit expliziten Unsicherheitsmarkierungen beruhen. Bitten Sie den Agenten am Ende, die Sitzung als Lernnotiz zu speichern.

</details>

<details>
<summary><b>Freier Chat mit Live-Bibliothekskontext — ACP Chat</b></summary>

Wählen Sie einen oder mehrere Einträge aus → öffnen Sie in der Sidebar den Tab **ACP Chat** → wählen Sie ein beliebiges konfiguriertes ACP-Backend und Modell → stellen Sie Fragen zu den ausgewählten Einträgen oder zur gesamten Bibliothek. Die Host Bridge liefert den strukturierten Kontext automatisch.

</details>

<details>
<summary><b>Semantische & hybride Suche über Aufsätze und Themen — Vektorsuche</b></summary>

Konfigurieren Sie einen Embedding-Anbieter unter `Einstellungen → Zotero Agents` (6 Protokolle, 13 Voreinstellungen, darunter OpenAI-kompatible Dienste und lokale Qwen3-Modelle) → öffnen Sie `Synthesis Workbench → Vektorsuche` → bauen Sie den Vektorindex auf und durchsuchen Sie Aufsätze oder Themenabschnitte semantisch.

</details>

<details>
<summary><b>Sammlungen kuratieren und Tag-Konformität prüfen</b></summary>

Nutzen Sie den **Sammlungs-Kurator**, um Bibliotheksaufsätze mit menschlicher Prüfung dem semantischen Umfang einer Sammlung zuzuordnen, und führen Sie jederzeit die **Tag-Prüfung** aus, um die Einhaltung des Vokabulars in Ihrer Bibliothek zu inspizieren, ohne Metadaten zu verändern.

</details>

---

## Vollständiger offizieller Workflow-Katalog

<details>
<summary>Alle 21 offiziellen Workflows + Debug Probe aufklappen</summary>

Workflows, die den Skill-Runner-Vertrag nutzen, können auf **Backends des integrierten Agenten, ACP oder Skill-Runner** laufen — wählen Sie Backend, Modell und Modus in den Workflow-Ausführungseinstellungen, bevor Sie absenden. Die Spalte „Backend“ unten nennt die externen Optionen für jeden Workflow.

### Literaturverarbeitung

| Workflow | Backend | Beschreibung |
| --- | --- | --- |
| **Literaturanalyse** ⭐ | `ACP / Skill-Runner` | Erzeugt die Notizen Digest, Referenzen, Zitationsanalyse und Literaturbewertung; kann optional in die Tag-Regulierung übergehen |
| **Literatur-Erklärer** | `ACP / Skill-Runner` | Zustandsbehaftete mehrstufige Fragen und Antworten mit Evidenzprüfung und Erzeugung von Lernnotizen |
| **Vertiefendes Lesen von Literatur** | `ACP / Skill-Runner` | Erzeugt ein eigenständiges interaktives HTML-Dokument zum genauen Lesen mit Konzepten, Zitationen und optionaler Anreicherung aus der Bibliothek |
| **Literaturübersetzung** | `ACP / Skill-Runner` | Übersetzt wissenschaftliche Literatur mit Glossarverwaltung und Strukturerhalt |
| **Literaturmetadaten kuratieren** | `ACP / Skill-Runner` | Prüft und repariert bibliografische Metadaten anhand von Identifikatoren und wissenschaftlicher Suchevidenz |
| **Literatursuche und -import** | `ACP / Skill-Runner` | Durchsucht wissenschaftliche Quellen, prüft Kandidaten, recherchiert freigegebene Aufsätze und übernimmt sie in Zotero |
| **MinerU** | `Generic HTTP` | Konvertiert PDF-Anhänge in strukturiertes Markdown und Bildartefakte |

### Synthese und Schreiben

| Workflow | Backend | Beschreibung |
| --- | --- | --- |
| **Themenplaner** | `ACP / Skill-Runner` | Organisiert Bibliotheksliteratur inkrementell in geplanten Themen und Topic-Graph-Beziehungen |
| **Themensynthese erstellen** | `ACP / Skill-Runner` | Dreistufige Sequenz (Vorbereitung → Kernanalyse → Finalisierung), die eine strukturierte Themensynthese erzeugt |
| **Themensynthese aktualisieren** | `ACP / Skill-Runner` | Aktualisiert eine bestehende Themensynthese inkrementell aus aktuellem Umfang und Bibliotheksänderungen |
| **Literaturrahmen des Manuskripts** | `ACP / Skill-Runner` | Erzeugt interaktiv LaTeX-Entwürfe für Einleitung und verwandte Arbeiten aus ausgewählten Themen und Evidenz |
| **Forschungspaket exportieren** | `ACP / Skill-Runner` | Stellt ein portables Forschungspaket aus Themenberichten, Metadaten, Kernquellen und Analyse-Nutzdaten zusammen |

### Kuration und Werkzeuge

| Workflow | Backend | Beschreibung |
| --- | --- | --- |
| **Tag-Initialisierung** | `ACP / Skill-Runner` | Erstellt interaktiv ein kontrolliertes Tag-Vokabular aus Bibliotheksevidenz |
| **Tag-Regulator** | `ACP / Skill-Runner` | Normalisiert bestehende Tags gegen das kontrollierte Vokabular und schlägt neue Tags zur Prüfung vor |
| **Tag-Prüfung** | `Pass-Through` | Prüft Bibliothekstags gegen das kontrollierte Vokabular, ohne Metadaten zu verändern |
| **Sammlungs-Kurator** | `ACP / Skill-Runner` | Findet Bibliotheksaufsätze, die der Bedeutung einer Sammlung entsprechen, und fügt freigegebene Treffer hinzu |
| **Repräsentatives Bild zur Digest hinzufügen** | `Pass-Through` | Wählt ein Bild aus analysierter Literatur und hängt es als repräsentative Abbildung an den Digest |
| **Notizen exportieren** | `Pass-Through` | Exportiert erzeugte Zotero-Analysenotizen in bearbeitbare externe Markdown-Dateien |
| **Notizen importieren** | `Pass-Through` | Importiert bearbeitete externe Analysedateien und aktualisiert bzw. ergänzt deren erzeugte Zotero-Notizen |
| **Literatur-Bundle exportieren** | `Pass-Through` | Exportiert ausgewählte übergeordnete Einträge, Sammlungen oder Bibliotheken mit untergeordneten Graphen und Nutzdaten in ein portables ZIP |
| **Literatur-Bundle importieren** | `Pass-Through` | Validiert ein Literatur-Bundle-ZIP und gleicht dessen Einträge, Anhänge und Notizen mit der Zielbibliothek ab |

### Diagnose

| Workflow | Backend | Beschreibung |
| --- | --- | --- |
| **Debug Probe** | Mehrere | Suite von Diagnosesonden zur Verifikation von Sequenzübergaben, Apply-Verträgen, interaktiven Auswahlmöglichkeiten, Host Queue und Host Bridge-Konnektivität |

</details>

---

## Synthesis Workbench

Die Kernworkflows helfen Ihnen, einzelne Aufsätze zu analysieren; die **Synthesis Workbench** ordnet diese Ergebnisse in eine dauerhafte, abfragbare Wissensschicht ein.

Im Hintergrund läuft Synthesis auf einem **nativen Rust-Sidecar**, das direkt im universellen XPI für sieben Plattformen gebündelt ist. Schwere Vorgänge — Referenz-Scans, Graph-Neuaufbauten, Vektorindizierung und WebDAV-Synchronisation — laufen außerhalb des UI-Threads von Zotero als dauerhafte **Public Maintenance Operations** mit expliziten Fortschritts-, Abbruch-, Wiederholungs- und Wiederherstellungssteuerungen. Nach einem Neustart wartet ausstehende Arbeit auf eine ausdrückliche Fortsetzung, statt externe Seiteneffekte blind erneut abzuspielen.

Die Workbench öffnet sich als vollständiger Workspace-Tab mit **8 Navigationsflächen** plus dem **Topic Reader**:

| Oberfläche | Funktion |
| --- | --- |
| **Startseite** | Bibliotheksübersicht: Insight-Karten, Synchronisations- und Wartungsstatus, Prüfungszusammenfassung und aktive Themen |
| **Themen** | Themenverwaltung (erstellen / aktualisieren / durchsuchen) in Graph-, Raster- und Listenansicht |
| **Konzepte** | Vierschichtige Konzept-Wissensbasis (Konzept / Bedeutung / Alias / Beziehung), überlagerbar auf Themengraphen und im Reader |
| **Graph** | Visualisierung des Zitationsgraphen (kraftgerichtet / radial / Komponenten-Layout) mit Themenfilter, Zentralitäts-/Frontier-Kennzahlen und eigenständigem HTML-Export |
| **Index** | Index kanonischer Referenzen: Aufsatzregister, Zitationsverknüpfungen, globale Suche, Zusammenführen/Deduplizieren/Umleiten |
| **Vektorsuche** | Optionale semantische & hybride Suche über Aufsätze und Themenabschnitte, gestützt auf konfigurierbare Embedding-Verbindungen (6 Protokolle, 13 Voreinstellungen, darunter lokale Qwen3-Modelle) |
| **Tags** | Verwaltung des kontrollierten Tag-Vokabulars und Freigabe von KI-Tag-Vorschlägen (Promote / Discard) |
| **Überprüfung** | Einheitliche Prüfungswarteschlange für Zitationstreffer, Konzeptvorschläge und Themengraph-Beziehungen (annehmen / ablehnen / im Batch anwenden) |

Beim Öffnen eines Themas gelangen Sie in den **Topic Reader** mit 8 strukturierten Abschnitten (*Overview*, *Taxonomy*, *Claims*, *Compare*, *Future Directions*, *Coverage*, *References*, *Report*), einem Präsentationsmodus **Topic Slides** und **eigenständigen HTML- / Slides-Exporten** zum Teilen außerhalb von Zotero.

Die Workbench enthält außerdem eine **dauerhafte WebDAV-Bundle-Synchronisation**, die deterministische strukturierte Assets (Tag-Vokabulare, Themensynthesen, Konzept-Wissensbasen, freigegebene Verknüpfungen) zwischen Geräten austauscht, ohne die lebende SQLite-Datenbank zu replizieren.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Startseite der Synthesis Workbench" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Zitationsgraph" width="100%" /></td>
</tr>
</table>

---

## Assistenten-Workspace & Sidebar

Arbeiten Sie mit Agenten zusammen, ohne Zotero zu verlassen — über drei einheitliche Interaktionsmodi, mit einem **gruppierten, durchsuchbaren Modellwähler mit Favoriten pro Backend**, einem **stillen Ausführungsmodus**, einklappbaren Statusköpfen und strukturierten Freigaben für Schreibberechtigungen:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — Fortlaufende Unterhaltung mit Live-Bibliothekskontext</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — Durchgängige lokale Agent-Workflow-Ausführungen mit Transkripten und Freigaben</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Gehostete Skill-Runner-Ausführungen überwachen und mit ihnen interagieren</sub></td>
</tr>
</table>

---

## Host Bridge, MCP & externe Agenten

Beim Start von Zotero hostet das Plugin einen lokalen **Host Bridge**-Dienst, damit externe Agenten (Codex, OpenCode, Claude Code, Hermes, eigene Skripte oder Automatisierungsläufer) Ihre Bibliothek lesen, Synthesis-Indizes abfragen und Workflows sicher auslösen können.

| Fähigkeit | Beschreibung |
| --- | --- |
| **Bibliotheks- & Volltextzugriff** | Einträge, Notizen, Anhänge, Tags, Sammlungen, lexikalische Suche und autorisierte Volltextbeschaffung lesen |
| **Workflow- & Queue-Steuerung** | Zotero-Workflows über die native Host Queue entdecken, validieren, auslösen und überwachen |
| **Synthesis-Abfragen** | Zitationsgraphen, kanonische Referenzen, Konzepte, Themen, Tags und lexikalische/semantische Evidenz abfragen |
| **MCP-Server** | Integrierter MCP-Server, der **100 öffentliche Fähigkeiten** als strukturierte Werkzeuge für ACP- und MCP-Clients spiegelt |
| **Native CLI (`zotero-bridge`)** | **146 Unterbefehle**, ausgeliefert als vorkompilierte Rust-Binärdateien für 7 Plattformen (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Lokale Sicherheit** | Token-Authentifizierung + Schreibfreigabe auf Zotero-Seite + bereichsgebundene Handles; Ihre Bibliothek bleibt lokal |

```mermaid
graph TD
    Agent([Externe Agenten <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (Token + Freigabe)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero-Host-Prozess]
        HB --> API[Bibliotheks- & Queue-API <br/> items / notes / attachments / workflows]
        HB --> Synth[Synthesis Native Sidecar <br/> graph / references / concepts / topics / search]
        HB --> MCP[MCP Server <br/> 100 gespiegelte öffentliche Fähigkeiten]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Dreischichtige agentenorientierte Oberflächen

Die Host Bridge veröffentlicht eine geschichtete Skill-Architektur, damit externe Agenten genau auf der Autonomiestufe integrieren können, die Sie wünschen:

| Schicht | Oberfläche | Rolle |
| --- | --- | --- |
| **Minimum** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | Native `zotero-bridge` CLI + offline maschinenlesbare Befehlsverträge (`surface describe` / `surface search`) |
| **Generisch** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Sechs im XPI gebündelte Aufgaben-Skills (`library-agent`-Koordinator + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Gehostet** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Residentes Hermes-Profil mit lokalem Cache/Journal, Überwachung laufender Ausführungen, Benachrichtigungen und geplanter Wartung |

---

## Einklinkbare Workflow-Engine

Das Plugin selbst ist eine **generische Ausführungshülle** — alle Domänen-Workflows werden in externen Paketen ausgeliefert:

- **Entkoppelte Content-Pakete**: Offizielle Workflows über die Kanäle `stable`, `beta` und `dev` installieren und aktualisieren, ohne auf ein Plugin-Release zu warten
- **Deklarative Manifeste & Hooks**: Metadaten, Parameter, `validateSelection`-Regeln sowie `preflight`-, `buildRequest`- und `applyResult`-Hooks in `workflow.json` + schlanken JS-Modulen definieren
- **Sequenzorchestrierung**: Mehrere Skills mit Dateiübergabe, Workspace-Isolation und Wiederherstellung verketten
- **Multi-Backend-Routing**: Denselben Skill-Runner-Vertragsworkflow auf dem integrierten Agenten, ACP oder Skill-Runner ausführen, neben Generic HTTP- und Pass-Through-Workflows
- **11-Sprachen-Lokalisierung**: Integrierte UI und offizielle Workflow-Pakete werden in `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT` und `ru-RU` ausgeliefert

> Anleitung für eigene Workflows: [Dokumentation zu benutzerdefinierten Workflows](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Integrierter Markdown-Reader

**Doppelklicken Sie auf einen beliebigen `.md`-Anhang** in Zotero, um ihn direkt in Zotero zu lesen, ohne zu einem externen Editor zu wechseln.

| Funktion | Beschreibung |
| --- | --- |
| **Gliederungsnavigation** | Analysiert die Überschriftenhierarchie (`h1`–`h4`) in eine anklickbare Gliederung in der linken Sidebar |
| **Volltextsuche** | Stichwortsuche mit hervorgehobenen Treffern |
| **Mathematische Formeln** | KaTeX-Darstellung für Inline- und Block-LaTeX-Gleichungen |
| **Code-Hervorhebung** | `highlight.js`-Syntaxhervorhebung für gängige Sprachen |
| **Lesesteuerung** | Einstellbare Schriftgröße (`12px`–`24px`) und Umschalter für schmale (`860px`) / breite (`1160px`) Spaltenbreite |
| **Schnellaktionen** | Markdown-Quelltext oder Dateipfad kopieren oder in der Standardanwendung des Systems öffnen |
| **Automatisches Theme** | Folgt automatisch den hellen und dunklen Themes von Zotero |

Gerendert über `markdown-it` mit HTML-Bereinigung. Sie können den integrierten Reader jederzeit in den Einstellungen deaktivieren und zum Standardöffner Ihres Betriebssystems zurückkehren.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Integrierter Markdown-Reader" width="640" />
</p>

---

## KI-Engines & Kosten

Zotero Agents bindet Sie an keinen Modellanbieter. Nutzen Sie den integrierten Agenten mit ChatGPT-Tarif oder API-Schlüssel eines Modelldiensts direkt in Zotero oder verbinden Sie Ihr eigenes Agent-Abonnement, Ihren Coding Plan, Ihre kostenlose Stufe oder Ihren API-Schlüssel über ein externes Backend — **kein Zwischenhändler und kein Token-Aufschlag**. Der Backend Manager enthält **38 integrierte ACP-Voreinstellungen** für die wichtigsten Coding-Agenten und CLIs.

### Sorgen um Token-Kosten?

Jeder offizielle Skill ist mit strukturierten Verträgen und Verifikationsprüfungen konzipiert, sodass **auch kleinere oder lokal betriebene Modelle zuverlässige Ergebnisse liefern**. Sie benötigen nicht das teuerste Frontier-Modell für die Routineverarbeitung von Aufsätzen.

### Kostenreferenz

| Option | Kosten | Beschreibung |
| --- | --- | --- |
| **Kilo Code Auto Free** | Kostenlos | Der integrierte Auto-Free-Modus leitet jede Anfrage an ein verfügbares kostenloses Modell weiter, ohne API-Schlüssel |
| **OpenCode Zen / OpenRouter Free** | Kostenlos | Integrierte kostenlose Modelle in OpenCode Zen oder Modelle der kostenlosen Stufe über OpenRouter (ratenbegrenzt, kostenlos) |
| **DeepSeek V4 Flash** | ~￥2 / Aufsatz | Pay-as-you-go; ein vollständiger Lauf der Literaturanalyse kostet weniger als ￥2 pro Aufsatz |
| **Coding Plan** | Fester Monatspreis | Nutzungsbasierte Coding Plans (z. B. Bailian, Zhipu), aufgerufen über Coding-Agenten, machen die Stapelverarbeitung günstig |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | $10/Monat (erster Monat $5) | Hohes DeepSeek V4 Flash-Kontingent; ein Abonnement über [diesen Link](https://opencode.ai/go?ref=SZDFT9GZKW) gewährt Ihnen und dem Autor je $5 Guthaben |

### Einschränkungen der kostenlosen Stufe

| Einschränkung | Was Sie erwartet |
| --- | --- |
| **Ratenbegrenzung** | Gedrosselt auf etwa 5–20 Anfragen/Minute je nach Anbieterlast; Stapelläufe werden entsprechend langsamer |
| **Nebenläufigkeit** | Meist auf eine gleichzeitige Anfrage begrenzt; parallele Workflows können in die Warteschlange geraten oder fehlschlagen |
| **Modellverfügbarkeit** | Kostenlose Pools können zu Spitzenzeiten erschöpft sein (`model unavailable` / `capacity exceeded`) |
| **Modellrotation** | Anbieter können die zugrunde liegenden Modelle ohne Vorankündigung austauschen, was zu Qualitätsschwankungen zwischen Läufen führt |
| **Keine SLA** | Kostenlose Endpunkte bieten keine Verfügbarkeitsgarantie |

> Für zuverlässige Stapelverarbeitung amortisiert sich ein günstiger kostenpflichtiger Plan (OpenCode Go oder ein Coding Plan) in der Regel durch die eingesparte Zeit.

### Vergleich beliebter Engines

| Engine | Am besten für | Kosten | Empfehlung |
| --- | --- | --- | --- |
| **Codex** | Ausgewogenes Verhältnis von Geschwindigkeit und Analysequalität, mit Anzeige des Denkflusses | Kostenlose Stufe (eingeschränkt) / Kostenpflichtig | ⭐⭐⭐ Erste Wahl |
| **Kilo Code** | Integrierter Auto-Free-Modus und XDG-isolierte Konfiguration; unterstützt auch kostenpflichtige API-Schlüssel | **Kostenlos** (Auto Free) / Kostenpflichtig | ⭐⭐⭐ Beste kostenlose Option |
| **OpenCode** | Starke Literaturleistung mit Qwen3.5-Plus / Kimi-K2.5 / GLM-5; unterstützt Zen-Kostenstufe, OpenRouter und [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Kostenlos (Zen / OpenRouter) oder günstig (Go) | ⭐⭐⭐ Sehr empfohlen |
| **Qwen Code** | Nutzer im Alibaba-Ökosystem in Kombination mit dem Bailian Coding Plan | Abhängig vom Plan | ⭐⭐ Optional |
| **Gemini CLI** | Leichtgewichtige oder explorative Aufgaben | Kostenlose Stufe verfügbar | ⭐ Durchschnittlich |
| **Claude Code** | Hohe Anweisungstreue, langsamer/kostspieliger bei großen Stapeln | Kostenpflichtig | Nach Bedarf |

> Siehe [ACP-Backend-Konfiguration](https://leike0813.github.io/zotero-agents/backends/acp) für alle 38 Voreinstellungen und [Skill-Runner Engine-System](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) für die Einrichtung gehosteter Engines.

---

## Architekturübersicht

<details>
<summary>Architekturdiagramm aufklappen</summary>

```mermaid
flowchart TD
    Trigger([Benutzer / externer Auslöser: Menü · Dashboard · Sidebar · Host Bridge]) --> Context[Auswahlkontext]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Workflow-Engine]

    subgraph Metadata [Entkoppelte Content-Pakete]
        Manifest[workflow.json + Hook-Skripte]
        Config[Backend-Routing: Integrierter Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Provider-Registry] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Provider auflösen]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(Aufgabenwarteschlange <br/> FIFO + Nebenläufigkeitssteuerung)]

    Queue --> RunType{Ausführungstyp}
    RunType -->|Einzeln| Single[Einzelausführung]
    RunType -->|Sequenz| Seq[Sequenzausführung]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult-Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero-Host-Handler <br/> Notizen · Tags · Anhänge · Einträge]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis Sidecar <br/> SQLite · Zitationsgraph · Themen · Vektorindex]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Gestaltungsprinzip:** Die Zotero-Bibliothek bleibt die Quelle der Wahrheit für Bibliotheksfakten; Workflow-Pakete deklarieren die Domänenlogik; das Plugin orchestriert Ausführung und Freigaben; das gebündelte Rust-Sidecar verantwortet die Synthesis-Persistenz und die schwere Berechnung.

</details>

---

## Aktueller Umfang und Hinweise

| Bereich | Aktueller Stand |
| --- | --- |
| **Zotero-Plattformmatrix** | Blockierende CI auf realen Hosts deckt Zotero 7.0.32, 9.0.6 und 10.0.1 unter Windows x64 und Linux x64 ab; macOS Intel/Apple Silicon durchläuft für Zotero 10 formale XPI-Smoke-Tests als nicht blockierende Evidenz |
| **Vektorabfrage (optional)** | Embedding-Konfiguration (6 Protokolle, 13 Voreinstellungen), lokaler Vektorindex und hybride Suche sind implementiert und bis zur Konfiguration deaktiviert; Live-Benchmarks der Anbieter und Latenzprofile für kalte Datenträger bei großen Bibliotheken werden noch erhoben |
| **WebDAV-Synchronisation** | Tauscht deterministische dauerhafte Assets aus, ohne lebende SQLite-Dateien zu kopieren; manuelle Synchronisation mit regelmäßigen lokalen Sicherungen von `<Zotero Data>/zotero-agents/` wird empfohlen |
| **Sehr große Bibliotheken** | Die Auslagerung an das Rust-Sidecar hält die UI reaktionsfähig, während die formale Benchmark-Abstimmung für 10k+ Einträge noch andauert |

> Einen Fehler oder Sonderfall gefunden? Bitte eröffnen Sie ein Issue unter [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Entwicklerdokumentation

<details>
<summary>Lokalen Entwicklungsleitfaden & Dokumentationsindex aufklappen</summary>

### Voraussetzungen

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Rust-Toolchain** (erforderlich beim lokalen Bauen des Synthesis-Sidecars, der `zotero-bridge` CLI oder der Windows-ACP-WebSocket-Bridge)
- Lokale Zotero-Installation, konfiguriert in `.env` (für Live-Host-Entwicklung und Zotero-E2E-Tests)

### Häufige Befehle

```bash
npm install               # Abhängigkeiten des Workspace installieren
npm start                 # Dev-Serve mit Watch + automatisch verwaltetem Mock Skill-Runner + Zotero-Start
npm run start:direct      # Zotero direkt mit gebautem Plugin starten (ohne Watch/Mock)
npm run harness:ui        # Schreibgeschützter Browser-UI-Harness (http://127.0.0.1:5177, ohne Zotero)
npm run lint:check        # Prettier + ESLint-Prüfung
npm run test:node         # Aufgeteilte Node-Unit- und Vertragstests (schnelle lokale Schleife)
npm run test:lite         # Reale Zotero-Lite-Regression (core / ui / workflow)
npm run test:full         # Vollständige Zotero-Regression + System-E2E
npm test                  # Vollständiges Routine-Gate (Governance + Native Stage1 + Node + Rust + Zotero Full/E2E)
npm run build             # Aktualitätsprüfungen + Hilfe-Dokumentation + Plugin/XPI-Build + Typechecks
```

Den vollständigen gruppierten Befehlskatalog finden Sie unter `scriptComments` in [package.json](package.json) (zuerst Maintainer-Befehle, danach Agenten-/interne Skripte).

### Dokumentationsindex

| Dokument | Beschreibung |
| --- | --- |
| [Architekturfluss](docs/architecture-flow.md) | Überblick über die durchgängige Ausführungspipeline |
| [Entwicklungsleitfaden](docs/dev_guide.md) | Kernmodule, Konfigurationsmodell und Ausführungskette |
| [Workflow-Komponenten](docs/components/workflows.md) | Manifest-Schema, Hooks, `validateSelection`, Ausführungssemantik |
| [Provider-Komponenten](docs/components/providers.md) | Provider-Verträge und Anfragetypen |
| [ACP-Backend-Voreinstellungen](docs/components/acp-backend-presets.md) | 38 ACP-Voreinstellungen, verwalteter `npx`-Cache und Isolationsregeln |
| [Host Bridge CLI-Handbuch](docs/host-bridge-cli.md) | Verbindung, Befehle, Handles, Freigaben und Protokoll |
| [Host Bridge-Agentenoberflächen](docs/components/host-bridge-agent-surfaces.md) | Dreischichtige agentenorientierte Architektur und Governance |
| [Synthesis-Schicht](docs/synthesis-layer/README.md) | Natives Rust-Sidecar, Domänenmodell, Zitationsgraph, Konzepte, Vektorabfrage, WebDAV |
| [Test-Framework](docs/testing-framework.md) | Dual-Runtime-Suiten, Node-Shards, tiefe Stresstests, CI-Gates |
| [Zotero-E2E-Leitfaden](docs/dev/zotero-e2e.md) | E2E-Einrichtung auf realen Hosts, Stresstests und native Absturzdiagnose |

</details>

---

## Benutzerdokumentation

Das vollständige Benutzerhandbuch finden Sie unter [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (in 9 Sprachen verfügbar).

Es behandelt Installation, offizielle Inhalts-Pakete, die Einrichtung von Integrierter Agent- / ACP- / Skill-Runner- / Generic HTTP-Backends, den Backend Manager, jeden offiziellen Workflow, das Dashboard, die Assistenten-Sidebar, die Synthesis Workbench, die Vektorsuche, die WebDAV-Synchronisation, Host Bridge / MCP / Hermes Librarian, die Einstellungen und die Entwicklung eigener Workflows.

---

## Lizenz

[AGPL-3.0-or-later](LICENSE)

## Danksagung

- Basiert auf [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Verwendet [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Unterstützt vom Plugin-Ökosystem durch [@windingwind](https://github.com/windingwind)
