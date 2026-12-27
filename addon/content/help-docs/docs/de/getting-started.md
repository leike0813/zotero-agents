# Erste Schritte

## 1. Offizielle Workflow-Pakete installieren

Das Plugin selbst enthält keine Geschäftslogik. Nach der Installation des Plugins müssen Sie zunächst das offizielle Inhalts-Paket für Workflows installieren:

1. Klicken Sie mit der rechten Maustaste auf einen beliebigen Zotero-Eintrag → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. Warten Sie, bis der Download und die Installation abgeschlossen sind
3. Nach erfolgreicher Installation sind alle offiziellen Workflows im Dashboard sichtbar

Sie können die offiziellen Pakete auch jederzeit über **Zotero → Einstellungen → Zotero Agents** installieren oder aktualisieren.

Offizielle Inhalts-Pakete werden unabhängig über die Kanäle `stable` / `beta` / `dev` verteilt, und das Plugin prüft beim Start automatisch auf Aktualisierungen.

## 2. Ein Backend konfigurieren

### Integrierter Agent (empfohlen)

Weder eine lokale Agent-CLI noch ein separater Backend-Dienst ist erforderlich. Der integrierte Agent verbindet sich direkt in Zotero mit Modelldiensten und nutzt entweder Ihren ChatGPT-Tarif oder einen API-Schlüssel.

1. Öffnen Sie **Zotero → Einstellungen → Zotero Agents** und klicken Sie auf **Einstellungen des integrierten Agenten öffnen** (oder **Extras → Backend Manager → Built-in Agent**)
2. Wählen Sie unter **Erste Schritte** die Option **ChatGPT-Tarif verwenden** und schließen Sie Anmeldung sowie Tarifbestätigung im Browser ab, oder wählen Sie **API-Schlüssel eines Modelldiensts verwenden**, den Dienst aus und speichern Sie den API-Schlüssel
3. Fügen Sie bei Bedarf ein Modell hinzu, wählen Sie das Standardmodell für Unterhaltungen und Skill Runs und schließen Sie das Einstellungsfenster

Die Nutzung des ChatGPT-Tarifs sowie Gebühren des Modellanbieters gelten für Unterhaltungen, Workflows und Verbindungstests.

Externe Backends bleiben im Backend Manager verfügbar:

### ACP-Backend

ACP eignet sich, wenn Sie bereits einen kompatiblen Agenten verwenden. Prüfen Sie vor dem Hinzufügen im Backend-Manager, welche Installation und Anmeldung das Preset voraussetzt.

1. Öffnen Sie **Extras → [Backend Manager](#doc/backends%2Fbackend-manager)**
2. Wechseln Sie zum Reiter **ACP**
3. Wählen Sie Ihr Agent-Tool aus dem Dropdown-Menü **Add from Preset** (Codex / OpenCode / Claude Code usw.)
4. Das Preset füllt den Befehl automatisch aus; klicken Sie auf **Save** in der unteren rechten Ecke

**Erste Verwendung eines Agent-Tools?** Informationen zur Installation finden Sie in der offiziellen Dokumentation des jeweiligen Tools:

| Agent | Installationsleitfaden |
|-------|----------------------|
| **OpenCode** | [opencode.ai docs](https://opencode.ai/docs) |
| **Codex** | [OpenAI Codex docs](https://platform.openai.com/docs) |
| **Claude Code** | [Anthropic docs](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Google docs](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Alibaba Cloud docs](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ Details siehe [ACP-Backend-Konfiguration](#doc/backends%2Facp)

### MinerU-Backend (für PDF-Parsing)

Der MinerU-Workflow kann PDFs in Markdown umwandeln und ist damit der ideale Vorverarbeitungsschritt für alle nachfolgenden Literaturanalysen. Die Konfiguration ist unkompliziert:

1. Besuchen Sie [mineru.net](https://mineru.net), um ein Konto zu registrieren, und fordern Sie ein API-Token unter **API → API Management** an
2. Öffnen Sie **Extras → [Backend Manager](#doc/backends%2Fbackend-manager)**
3. Wechseln Sie zum Reiter **Generic HTTP**, klicken Sie auf **Generic HTTP Profil aus Voreinstellung hinzufügen** und wählen Sie `MinerU Official`
4. Ersetzen Sie den Token-Platzhalter durch Ihr API-Token und behalten Sie Authentication `bearer` sowie Timeout `600000` bei
5. Klicken Sie auf **Save** in der unteren rechten Ecke

→ Details siehe [MinerU-Benutzerhandbuch](#doc/workflows%2Fmineru)

### Alternative: Docker-bereitgestellter Skill-Runner

Wenn Sie persistente Hintergrundverarbeitung oder LAN-Freigabe benötigen, können Sie den [Skill-Runner mit Docker bereitstellen](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment). Nach der Bereitstellung fügen Sie eine Backend-Instanz im SkillRunner-Reiter hinzu.

> Detaillierte Anweisungen finden Sie im [Backend Manager](#doc/backends%2Fbackend-manager).

## 3. Erste Unterhaltung und erster Workflow

### Erste Unterhaltung starten

Öffnen Sie die Seitenleiste über die Symbolleiste oder **Extras → Sidebar öffnen**. Wählen Sie unter **Unterhaltungen** den Eintrag **Zotero Agent**, wählen Sie bei Bedarf in der Symbolleiste ein Standardmodell, markieren Sie einen Eintrag und stellen Sie Ihre Frage. Wenn kein nutzbares Modell konfiguriert ist, klicken Sie auf **Konfigurieren**, um die Einstellungen des integrierten Agenten zu öffnen.

### Ersten Workflow ausführen

Klicken Sie mit der rechten Maustaste auf ein Paper (oder dessen `.md`-Anhang) → **Zotero Agents → Literaturanalyse**. Prüfen Sie vor dem Absenden Backend und Modell in den Ausführungseinstellungen. Wurde kein Backend ausdrücklich gewählt, bevorzugen Workflows mit Unterstützung für den integrierten Agenten ihn, sofern ein nutzbares Modell vorhanden ist; gespeicherte oder ausdrücklich gewählte externe Backends bleiben verfügbar. Ist kein nutzbares Modell vorhanden, öffnen Sie die Einstellungen direkt aus dem Workflow und kehren Sie zurück, ohne Ihren Entwurf zu verlieren. Ein vollständiger Lauf erstellt oder aktualisiert vier Notizen: **Digest**, **Referenzen**, **Zitationsanalyse** und **Literaturbewertung**.

## 4. Vollständiger Workflow

Nachfolgend wird ein vollständiger End-to-End-Workflow beschrieben. Es wird empfohlen, jeden Schritt der Reihe nach auszuprobieren. Wählen Sie zunächst ein Paper mit PDF-Anhang aus Ihrer Bibliothek aus.

### Schritt 1: PDF → Markdown (MinerU)

Klicken Sie mit der rechten Maustaste auf dieses Paper (oder direkt auf den PDF-Anhang) und wählen Sie **Zotero Agents → MinerU**. Nach einer kurzen Wartezeit wird eine `.md`-Datei des Paper-Inhalts im selben Verzeichnis wie das PDF generiert.

### Schritt 2: Den integrierten Markdown-Reader ausprobieren

Suchen Sie die neu generierte `.md`-Datei in der Zotero-Anhangliste und **doppelklicken Sie, um sie im integrierten Reader zu öffnen** — mit Gliederungsnavigation, Suche, mathematischer Formelwiedergabe und Code-Syntaxhervorhebung. Wenn Sie den integrierten Reader nicht verwenden möchten, können Sie ihn in den Einstellungen deaktivieren und auf den Standard-Öffner des Systems zurückgreifen.

→ Details siehe [Integrierter Markdown-Reader](#doc/markdown-reader)

Prüfen Sie vor dem Start eines Workflows im Ausführungsdialog, ob Backend, Modell und Modus korrekt gewählt sind. Verarbeiten Sie beim ersten MinerU-Lauf zunächst ein Paper und öffnen Sie den erzeugten Markdown-Anhang zur Kontrolle, bevor Sie einen Stapel starten.

### Schritt 3: Literaturanalyse durchführen

Klicken Sie mit der rechten Maustaste auf dieses Paper (oder direkt auf den `.md`-Anhang) und wählen Sie **Zotero Agents → Literature Analysis**. Ein vollständiger Lauf erzeugt vier Artefakte und legt vier Notizen unter dem Eintrag an oder aktualisiert sie:

| Notiz | Inhalt |
|-------|--------|
| **Digest** | Paper-Zusammenfassung — Forschungshintergrund, Methoden, Ergebnisse und Schlussfolgerungen |
| **References** | Strukturierte Referenzen — eine tabellarische Zitationsliste |
| **Citation Analysis** | Zitationsanalysebericht — Zitationskontext und Klassifizierung der Zitationsabsicht |
| **Literature Score** | Paper-Bewertung — Gesamtpunktzahl, Konfidenz und Bewertungsdimensionen |

Der Workflow überspringt einen Eintrag, wenn alle vier gültigen Ergebnisse vorliegen. Fehlt nur die Bewertung oder ist sie ungültig, wird ausschließlich die Bewertung neu erzeugt; die übrigen Notizen bleiben unverändert. Fehlt eines der ersten drei Ergebnisse, läuft die vollständige Analyse.

→ Details siehe [Literaturanalyse](#doc/workflows%2Fliterature-analysis)

### Schritt 4: Interaktiver Literatur-Explainer

Wenn Sie Fragen zu diesem Paper haben, klicken Sie mit der rechten Maustaste und wählen Sie **Zotero Agents → Literature Explainer**. Die Seitenleiste öffnet das Chat-Panel, in dem Sie mit dem Agenten über den Inhalt des Papers sprechen können. Antworten werden anhand von Quellenbelegen geprüft; Zitate und Unsicherheitsmarkierungen lassen Sie die Grundlage prüfen und selbst entscheiden, worauf Sie sich stützen. Bitten Sie im Gespräch um eine Lernnotiz, wenn Sie die Ergebnisse festhalten möchten.

→ Details siehe [Literatur-Explainer](#doc/workflows%2Fliterature-explainer)

### Schritt 5: Deep Reading

Wenn Sie ein wichtiges Paper gründlich und systematisch lesen möchten, klicken Sie mit der rechten Maustaste und wählen Sie **Zotero Agents → Deep Reading**. Der Agent erstellt ein aufbereitetes, eigenständiges HTML-Dokument — einschließlich Abschnittsanalyse, Schlüsselkonzepte, Referenzen und zweisprachiger Übersetzungen. Angereichert mit Ihren Bibliotheksinformationen (falls verfügbar) trägt dieses Dokument auch den breiteren Forschungskontext, verwandte Konzepte und Schlüsselfragen.

→ Details siehe [Deep Reading](#doc/workflows%2Fliterature-deep-reading)

### Schritt 6: Themensynthese — Von einzelnen Papers zum Gesamtbild

Sobald Ihre Bibliothek eine gewisse Größe erreicht hat und die relevanten Papers alle einer Literaturanalyse und Tag-Normalisierung unterzogen wurden, können Sie eine Themensynthese erstellen.

Starten Sie im Dashboard **Create Topic Synthesis** und formulieren Sie Ihre Forschungsfrage. Prüfen Sie anhand der Quellen im Bericht, welche Arbeiten die Aussagen stützen und wo Ihre Bibliothek Lücken aufweist.

→ Details siehe [Themensynthese](#doc/workflows%2Ftopic-synthesis)

## Nächste Schritte

- **Stapelverarbeitung**: Führen Sie die [Literaturanalyse](#doc/workflows%2Fliterature-analysis) für Papers in Ihrer Bibliothek massenhaft durch, um die Grundlage für die Synthese zu schaffen
- **Tag-System**: Verwenden Sie den [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper), um ein kontrolliertes Vokabular zu erstellen und Ihre Metadaten zu standardisieren
- **Graph-Erkundung**: Visualisieren Sie Ihr Zitationsnetzwerk im [Synthesis Workbench](#doc/synthesis%2Findex)
- **Eigene Entwicklung**: Lesen Sie [Benutzerdefinierte Workflows](#doc/workflows%2Fcustom%2Findex), um eigene Workflows zu erstellen
- **Probleme melden**: Melden Sie Probleme auf [GitHub](https://github.com/leike0813/zotero-agents/issues) oder [Gitee](https://gitee.com/leike0813/zotero-agents/issues)
