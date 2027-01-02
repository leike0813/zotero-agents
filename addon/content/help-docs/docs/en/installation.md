# Installation Guide

## System Requirements

- **Zotero**: 7.0–10.x
- **Platform**: Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **About Zotero Versions**: Automated real-host gates pin Zotero 7.0.32, 9.0.6, and 10.0.1 on Windows x64 and Linux x64. Zotero 10 formal-XPI smoke also runs on macOS Intel and Apple Silicon as non-blocking evidence. Other patch releases remain inside the declared 7–10 range but are not individually represented in the matrix.
>
> The development manifest also allows Zotero 11. Testing on 11.0.1 is pending. The published plugin and official workflows still require Zotero 10 or earlier.

## Installing the Plugin

### From GitHub/Gitee Release (Recommended)

1. Visit [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) or [Gitee Releases Mirror](https://gitee.com/leike0813/zotero-agents/releases)
2. Download the latest `.xpi` file
3. In Zotero, open **Tools → Add-ons**
4. Click the gear icon and select **Install Add-on From File...**
5. Select the downloaded `.xpi` file

### Via Zotero Plugin Marketplace

If you have the [Zotero Plugin Marketplace](https://github.com/syt2/zotero-addons) plugin installed, you can search for and install Zotero Agents directly from the marketplace:

1. Click the <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> icon in the Zotero toolbar to open the marketplace
2. Search for **Zotero Agents**
3. Click install

### Building from Source

To build the plugin from source, use Node.js 24 or later and follow the [build preflight](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md) for your checkout. It covers the native components and workflow content required to produce the XPI.

## Installing Official Workflow Packages

The plugin ships with **no built-in business logic**. All workflows are provided through separate official workflow packages.

### Method 1: Menu Installation (Recommended)

1. After restarting Zotero, right-click any item → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. The plugin automatically downloads the latest official packages from GitHub / Gitee
3. A success notification appears upon completion; all official workflows will then be visible in the Dashboard

### Method 2: Install from Preferences

1. Open **Zotero → Settings → Zotero Agents**
2. In **Official Workflow Package**, select your channel and click **Check for Updates**.
3. Review the available package and choose **Install** or **Update**.

### Update Mechanism

- The plugin automatically checks for new versions of official packages on startup
- A confirmation dialog appears when a new version is available
- The workflow list is automatically reloaded after updating

Official Workflow Package Repository: [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Gitee Mirror](https://gitee.com/leike0813/zotero-agents-workflows)

The plugin and the official workflow package have separate version numbers. For a released plugin, start with `stable`. Choose `beta` or `dev` when testing that channel. In Zotero Agents settings, check the installed package version and channel. If an update is marked incompatible, read the reason shown, check the required Zotero and plugin versions, then check for updates again. After upgrading, use [Dashboard](#doc/dashboard) to review any legacy literature artifacts found in your personal library.

## Verifying the Installation

1. Restart Zotero
2. You should see the **Zotero Agents** icon in the Zotero toolbar
3. Right-click any item — the **Zotero Agents** submenu should appear (with available workflows)

If the right-click menu only shows a **📦 Install Official Workflow Packages** option, the official packages have not been installed yet — follow the instructions above to install them. After successful installation, proceed to [Getting Started](#doc/getting-started) to configure a backend and run your first workflow.
