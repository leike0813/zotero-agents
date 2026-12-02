# Einstellungen

Die Zotero-Agents-Einstellungen befinden sich unter **Zotero → Einstellungen → Zotero Agents** (Windows/Linux) oder **Zotero → Preferences → Zotero Agents** (macOS).

## Workflow-Einstellungen

### Workflow-Verzeichnis

- **Pfad**: Benutzerdefiniertes Verzeichnis zum Speichern von Workflows
- **Standard-Speicherort**: `<Zotero Data>/zotero-agents/data/workflows`
- **Workflows durchsuchen**: Klicken Sie auf die Schaltfläche, um das Verzeichnis erneut zu durchsuchen und alle Workflows zu laden

### Skill-Verzeichnis

- **Pfad**: Benutzerdefiniertes Verzeichnis zum Speichern von Skill-Paketen
- **Durchsuchen**: Klicken Sie auf die Schaltfläche, um das Verzeichnis zu scannen und Skills zu laden

### Offizielle Workflow-Pakete

Offizielle Workflows werden über separate Content-Pakete vertrieben, entkoppelt vom Plugin selbst.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Workflow-Einstellungen-Seite" title="Workflow-Einstellungen-Seite" loading="lazy" /><figcaption>Workflow-Einstellungen-Seite</figcaption></figure>

| Einstellung | Typ | Beschreibung |
|-------------|-----|-------------|
| **Install Official Workflow Packages** | Schaltfläche | Das neueste offizielle Paket von GitHub / Gitee herunterladen und installieren |
| **Check for Updates** | Schaltfläche | Prüfen, ob eine neue Version remote verfügbar ist |
| **Status** | Text | Zeigt die aktuell installierte Paketversion und Kanalinformationen an |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="Inhalt des offiziellen Workflow-Pakets" title="Inhalt des offiziellen Workflow-Pakets" loading="lazy" /><figcaption>Inhalt des offiziellen Workflow-Pakets</figcaption></figure>

#### Update-Kanäle

Sie können aus drei Update-Kanälen wählen:

| Kanal | Beschreibung |
|-------|-------------|
| **stable** | Stabile Version (empfohlen) |
| **beta** | Beta-Version, enthält kommende Funktionen |
| **dev** | Entwicklungsversion, enthält die neuesten experimentellen Änderungen |

Nach dem Wechsel des Kanals klicken Sie auf **Check for Updates**, um das neueste Paket für diesen Kanal zu erhalten.

### Laufzeiteinstellungen

- **Skill Run Feedback aktivieren**: Wenn aktiviert, können Skill-Runs Markdown-Feedback-Sidecars schreiben, die vom Dashboard Skill-Feedback-Panel gesammelt werden

## Host Bridge

Ein eingebetteter HTTP-Service für den Zugriff externer KI-Tools und der CLI auf die Zotero-Bibliothek. Details siehe [Host Bridge](#doc/backends%2Fhost-bridge).

| Einstellung | Typ | Beschreibung |
|-------------|-----|-------------|
| **Enable MCP Server** | boolean | Zusätzlich die MCP-Protokollschnittstelle bereitstellen |
| **Disable Write Approval** | boolean | Gefährlich: Alle Schreib-Genehmigungen umgehen |
| **Enable LAN Access** | boolean | LAN-Zugriff erlauben |
| **Fixed Port** | boolean | Festen Port anstelle eines zufälligen verwenden |
| **Port Number** | number | Fester Port-Wert (Standard 26570) |
| **LAN IP** | string | Beworbene IP manuell angeben (leer lassen für automatische Erkennung) |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Host Bridge Einstellungsseite" title="Host Bridge Einstellungsseite" loading="lazy" /><figcaption>Host Bridge Einstellungsseite</figcaption></figure>

Aktions-Schaltflächen:

- **Start/Show Endpoint**: Den Dienst starten und die Endpoint-URL anzeigen
- **Rotate Token**: Das Sitzungstoken rotieren
- **Create/Rotate Master Token**: Ein persistentes Token generieren
- **Copy Master Token**: In die Zwischenablage kopieren
- **Copy Remote CLI Profile**: Die Remote-Verbindungskonfiguration abrufen
- **Install CLI**: `zotero-bridge` mit einem Klick installieren

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Host Bridge Gefährliche Aktionen Bereich erweitert" title="Host Bridge Gefährliche Aktionen Bereich erweitert" loading="lazy" /><figcaption>Host Bridge Gefährliche Aktionen Bereich erweitert</figcaption></figure>

## SkillRunner Lokales Backend

> ⚠️ Dieser Modus ist nur für Benutzer geeignet, die mit der Installation von Agent-Tools völlig unvertraut sind und Docker nicht nutzen können. Wenn Sie bereits einen ACP-Agenten haben oder Docker verwenden können, bevorzugen Sie bitte das [ACP-Backend](#doc/backends%2Facp) oder den [Docker-bereitgestellten Skill-Runner](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment).

Der lokale Skill-Runner wird zusammen mit dem Plugin gestartet und gestoppt — das Schließen von Zotero beendet alle Aufgaben. Funktionen der Laufzeitverwaltung:

| Funktion | Beschreibung |
|----------|-------------|
| **One-click Deploy** | Die neueste Version der Skill-Runner-Laufzeitumgebung herunterladen und installieren |
| **Start** | Den lokalen Skill-Runner-Prozess starten |
| **Stop** | Den laufenden lokalen Skill-Runner stoppen |
| **Uninstall** | Die installierten Laufzeitdateien entfernen |
| **Open Management UI** | Die Backend-Verwaltungsoberfläche im Plugin öffnen |
| **Open Skills Folder** | Das Verzeichnis öffnen, in dem Skill-Dateien gespeichert sind |
| **Refresh Model Cache** | Den Modelllisten-Cache des Backends aktualisieren |
| **Open Debug Console** | Die Backend-Log-Ausgabe anzeigen |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="SkillRunner Lokales Backend Einstellungsseite" title="SkillRunner Lokales Backend Einstellungsseite" loading="lazy" /><figcaption>SkillRunner Lokales Backend Einstellungsseite</figcaption></figure>

## Backend Manager

Alle Backend-Profile verwalten:

- Gruppiert nach Anbieter (SkillRunner, ACP, Generic HTTP)
- Backends hinzufügen/bearbeiten/löschen
- Jedes Backend kann konfiguriert werden mit: ID, Base URL, Bearer Token, Timeout

## Vector Retrieval {#vector-retrieval}

Konfiguriert den Einbettungsdienst für die Synthesis-**Vektorsuche**. Workbench und dieser Einstellungsbereich speichern über denselben Host-eigenen Einstellungspfad.

1. Fügen Sie unter **Verbindungen** eine Verbindung hinzu oder wählen Sie eine aus und geben Sie ihr einen aussagekräftigen Namen. Aktivieren Sie **Enable vector retrieval**.
2. Wählen Sie als **Protocol** OpenAI-kompatibel, Ollama, TEI, Cohere, Voyage oder Gemini.
3. Tragen Sie **Service URL** und die exakte **Model ID** ein. **Modelle suchen** kann vom Katalog angekündigte Modelle finden. Die Modellerkennung ist optional, und ihre Dimensionshinweise bestimmen nicht die tatsächliche Ausgabedimension.
4. Wählen Sie keine Authentifizierung, **Bearer-Token** oder **Benutzerdefinierter Header** mit einem Header-Namen. Der API-Schlüssel wird verschlüsselt gespeichert.
5. Klappen Sie bei Bedarf **Advanced options** auf. Setzen Sie **Vector dimensions** nur für Dienste, die eine explizite Ausgabegröße verlangen. Für passende Modelle konfigurieren Sie **Query prefix**, **Document prefix** und JSON-Parameter für `common` / `query` / `document`.
6. Klappen Sie **Primär- und Ersatzverbindungen** auf, wählen Sie eine Hauptverbindung und fügen Sie Ersatzverbindungen in Reihenfolge hinzu. Ersatzverbindungen werden vor dem Routing anhand der wirksamen Kodierungsidentität gefiltert.
7. Wählen Sie **Item metadata**, **Attachment full text**, **Analysis content** und **Include topic sections**. Wenn alle drei Paper-Quellen abgewählt und Topic-Abschnitte ausgewählt bleiben, entsteht ein reiner Topic-Index.
8. **Save** speichert die Einstellungen offline. Dabei wird keine Netzwerkanfrage ausgeführt und keine Indexierung gestartet. **Speichern und testen** speichert den Entwurf und führt die synthetische Abfrage-/Dokumentprüfung aus.

Eine erfolgreiche Prüfung zeichnet die tatsächlichen Dimensionen und die geprüfte Anfrage-/Kodierungskonfiguration auf. Nach einer fehlgeschlagenen Prüfung bleibt die Konfiguration gespeichert und wird als gespeichert, aber ungeprüft markiert. Änderungen an Endpunkt oder Zugangsdaten machen den vorherigen Test ungültig. Änderungen an Präfixen oder anderen wirksamen Kodierungsoptionen verändern die Indexidentität. Die neue Kodierung kann erst nach einem Neuaufbau verwendet werden.

Die nächsten Schritte erfolgen unter **Synthesis Workbench → Vektorsuche**. Klappen Sie **Indexdetails und Wartung** auf und wählen Sie **Index erstellen**, **Index aktualisieren** oder **Index neu erstellen**. Danach verwenden Sie **Semantische Suche** oder prüfen mit **Indexinhalt**. Der vollständige Ablauf für Aufbau, Wartung und Abfrage steht unter [Vektorsuche](#doc/synthesis%2Findex-and-citation#vector-search).

## WebDAV Sync

Geräteübergreifende dauerhafte Synchronisierung für das Synthesis Workbench. Details siehe [WebDAV Sync](#doc/synthesis%2Fwebdav-sync).

| Einstellung | Typ | Standard | Beschreibung |
|-------------|-----|----------|-------------|
| **Enable WebDAV Sync** | boolean | `false` | Hauptschalter |
| **Base URL** | string | `""` | WebDAV-Serveradresse |
| **Remote Path** | string | `"zotero-agents"` | Remote-Verzeichnispfad |
| **Username** | string | `""` | WebDAV-Benutzername |
| **Password/Token** | verschlüsselt | `""` | Passwort oder App-Token (AES-256-GCM-verschlüsselt) |
| **Auto Sync** | boolean | `false` | Synchronisierung nach jeder Änderung automatisch auslösen |
| **Auto Retry** | boolean | `false` | Bei Fehler automatisch wiederholen |

Aktions-Schaltflächen: Save Settings, Save Credential, Test Connection. Konfliktoptionen ergeben sich aus den aktuellen `allowedActions` der Serverantwort; das Vorgehen steht unter [WebDAV Sync](#doc/synthesis%2Fwebdav-sync#konfliktbehandlung).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="WebDAV Sync Einstellungsseite" title="WebDAV Sync Einstellungsseite" loading="lazy" /><figcaption>WebDAV Sync Einstellungsseite</figcaption></figure>

## Laufzeitdaten

Zeigt das Persistenz-Stammverzeichnis, die Laufzeitnutzung und Integritätsdiagnosen an:

- **Persistenz-Stammverzeichnis**: `<Zotero Data>/zotero-agents/`
- **Zustands- und Datenbäume**: Berichtet über Stammzustand, `data/`, `runtime/`, Cache, Protokolle, temporären Speicher und Integritätsprobleme
- **Verzeichnisgrößen**: Zeigt die aktuelle Nutzung des Persistenz-Stammverzeichnisses und seiner Diagnosebereiche
- **Diagnose-Panel**: Erkennt Dateisystem- und Datenbankprobleme, etwa zurückgehaltene WAL-Dateien oder Integritätsfehler

Die Zustandsdatenbanken, einschließlich `<Zotero Data>/zotero-agents/state/synthesis.db`, und angewendete Topic-`current`-Bäume sind in diesem Bereich nur diagnostisch und können hier nicht bereinigt werden.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="Laufzeitdaten und Persistenzverwaltungsseite" title="Laufzeitdaten und Persistenzverwaltungsseite" loading="lazy" /><figcaption>Laufzeitdaten und Persistenzverwaltungsseite</figcaption></figure>

## Allgemeine Optionen

- **Default Backend**: Die zu verwendende Standard-Backend-Instanz auswählen
- **Auto-start Local Backend**: Skill-Runner automatisch beim Start von Zotero starten
- **Log Level**: Den Protokollierungslevel festlegen
- **Enable Built-in Markdown Reader**: Wenn aktiviert, werden `.md`-Anhänge durch Doppelklick im integrierten Reader geöffnet; wenn deaktiviert, wird der Standard-Öffner des Systems wiederhergestellt (standardmäßig aktiviert)

## Einstellungsnavigationspfad

```
Zotero → Einstellungen → Zotero Agents
├── Workflow-Einstellungen
│   ├── Workflow-Verzeichnis
│   ├── Skill-Verzeichnis
│   ├── Offizielle Workflow-Pakete
│   └── Laufzeiteinstellungen
├── Host Bridge
│   ├── Dienst Start/Stop
│   ├── Netzwerk & Port
│   └── Token-Verwaltung
├── SkillRunner Lokales Backend
├── Backend Manager
├── Vector Retrieval
├── WebDAV Sync
├── Laufzeitdaten
└── Allgemeine Optionen
```
