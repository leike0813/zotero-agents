# Installationsleitfaden

## Systemanforderungen

- **Zotero**: 7.0 bis 10.x
- **Plattform**: Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **Zu den Zotero-Versionen**: Dieses Plugin unterstützt Zotero 7, 9 und 10. Unter Windows und Linux werden die repräsentativen Versionen 7.0.32, 9.0.6 und 10.0.1 getestet. Für Zotero 10 unter macOS liegt derzeit ein nicht blockierender formaler XPI-Smoke-Test vor; dies ist keine Aussage über alle früheren Patch-Versionen.
>
> Das Entwicklungsmanifest erlaubt auch Zotero 11. Der Test mit 11.0.1 steht noch aus. Das veröffentlichte Plugin und die offiziellen Workflows erfordern weiterhin Zotero 10 oder älter.

## Installation des Plugins

### Über GitHub/Gitee Release (empfohlen)

1. Besuchen Sie [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) oder [Gitee Releases Mirror](https://gitee.com/leike0813/zotero-agents/releases)
2. Laden Sie die neueste `.xpi`-Datei herunter
3. Öffnen Sie in Zotero **Extras → Add-ons**
4. Klicken Sie auf das Zahnradsymbol und wählen Sie **Add-on aus Datei installieren...**
5. Wählen Sie die heruntergeladene `.xpi`-Datei aus

### Über den Zotero Plugin Marketplace

Wenn Sie das [Zotero Plugin Marketplace](https://github.com/syt2/zotero-addons)-Plugin installiert haben, können Sie Zotero Agents direkt über den Marketplace suchen und installieren:

1. Klicken Sie auf das <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure>-Symbol in der Zotero-Werkzeugleiste, um den Marketplace zu öffnen
2. Suchen Sie nach **Zotero Agents**
3. Klicken Sie auf Installieren

### Aus dem Quellcode kompilieren

Für den Build aus dem Quellcode benötigen Sie Node.js ab Version 24. Prüfen Sie die nativen Komponenten und Workflow-Inhalte anhand der [Build-Anleitung](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md) für Ihren Quellstand, bevor Sie die XPI-Datei erstellen.

## Installation offizieller Workflow-Pakete

Das Plugin wird **ohne integrierte Geschäftslogik** ausgeliefert. Alle Workflows werden über separate offizielle Workflow-Pakete bereitgestellt.

### Methode 1: Menüinstallation (empfohlen)

1. Starten Sie Zotero neu, klicken Sie mit der rechten Maustaste auf einen beliebigen Eintrag → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. Das Plugin lädt automatisch die neuesten offiziellen Pakete von GitHub / Gitee herunter
3. Nach Abschluss wird eine Erfolgsmeldung angezeigt; alle offiziellen Workflows sind dann im Dashboard sichtbar

### Methode 2: Installation über die Einstellungen

1. Öffnen Sie **Zotero → Einstellungen → Zotero Agents**
2. Wählen Sie unter **Offizielles Workflow-Paket** den gewünschten Kanal und klicken Sie auf **Nach Updates suchen**.
3. Prüfen Sie das angebotene Paket und wählen Sie **Installieren** oder **Aktualisieren**.

### Update-Mechanismus

- Das Plugin sucht beim Start automatisch nach neuen Versionen der offiziellen Pakete
- Bei Verfügbarkeit einer neuen Version erscheint ein Bestätigungsdialog
- Nach dem Update wird die Workflow-Liste automatisch neu geladen

Offizielles Workflow-Paket-Repository: [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Gitee-Mirror](https://gitee.com/leike0813/zotero-agents-workflows)

Plugin und Workflow-Paket haben eigene Versionsnummern. Wählen Sie für die veröffentlichte Version zunächst `stable`, für gezielte Tests `beta` oder `dev`. In den Einstellungen von Zotero Agents sehen Sie Version und Kanal des installierten Pakets. Wird ein Update als inkompatibel angezeigt, prüfen Sie anhand der Meldung die benötigten Zotero- und Plugin-Versionen und suchen Sie erneut nach Updates. Gefundene ältere Analyseergebnisse Ihrer persönlichen Bibliothek können Sie nach dem Upgrade im [Dashboard](#doc/dashboard) prüfen.

## Überprüfung der Installation

1. Starten Sie Zotero neu
2. Sie sollten das **Zotero Agents**-Symbol in der Zotero-Werkzeugleiste sehen
3. Klicken Sie mit der rechten Maustaste auf einen beliebigen Eintrag — das **Zotero Agents**-Untermenü sollte erscheinen (mit verfügbaren Workflows)

Wenn das Kontextmenü nur die Option **📦 Install Official Workflow Packages** anzeigt, wurden die offiziellen Pakete noch nicht installiert — folgen Sie den obigen Anweisungen, um sie zu installieren. Nach erfolgreicher Installation fahren Sie mit [Erste Schritte](#doc/getting-started) fort, um ein Backend zu konfigurieren und Ihren ersten Workflow auszuführen.
