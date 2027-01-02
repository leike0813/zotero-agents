<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="Version GitHub" /></a>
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
  <strong>Français</strong> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Documentation</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Historique du dépôt :** Zotero Agents s'appelait auparavant **Zotero Skills**. L'ancien dépôt reste disponible à l'adresse https://github.com/leike0813/Zotero-Skills pour les versions historiques et les traces de migration.

---

<p align="center">
  <strong>Votre bibliothèque Zotero, propulsée par des agents IA.</strong><br/>
  <sub>Transformez la recherche documentaire, la lecture, la curation, la synthèse et la préparation de rédaction en connaissances de recherche auditables et réutilisables.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Démarrage_rapide-4_étapes-2ea44f?style=for-the-badge" alt="Démarrage rapide" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Télécharger-Dernière_version-0366d6?style=for-the-badge" alt="Télécharger" />
  </a>
</p>

---

Zotero Agents intègre des agents IA directement dans Zotero sous la forme d'un atelier de recherche de bout en bout. Les articles cessent d'être des PDF isolés : chaque passe de lecture, chaque correspondance de citation, chaque décision d'étiquetage et chaque revue de sujet s'accumulent dans votre bibliothèque sous forme de preuves structurées et inspectables.

Vous gardez la main sur le jugement scientifique tandis que les agents se chargent du gros du travail. Lancez **Analyse de littérature** pour générer en une seule passe un digest structuré, un tableau de références, une analyse des citations et un score d'article ; utilisez **Recherche et importation de littérature** pour découvrir, filtrer et ajouter des articles candidats après votre validation ; normalisez les étiquettes et réparez les métadonnées bibliographiques selon les règles de la bibliothèque ; ouvrez **Lecture approfondie** pour des vues HTML interactives de lecture attentive ; et lancez **Planificateur de sujets** ainsi que **Synthèse de sujet** pour cartographier les travaux fondateurs, les méthodes concurrentes et les lacunes ouvertes dans des rapports structurés et des diapositives de présentation.

Quatre sous-systèmes font fonctionner le plugin :

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Workflows enfichables** | **Barre latérale Assistant et espace de travail** | **Synthesis Workbench** | **Écosystème Host Bridge** |
| Packages de workflows découplés, installés indépendamment du shell du plugin, prenant en charge l’agent intégré, ACP, Skill-Runner, HTTP et les étapes locales | Discutez avec les agents via l’agent intégré ou ACP sur le contexte vivant de la bibliothèque, suivez les exécutions de skills, changez de modèle groupé et approuvez les actions d'écriture | Sidecar natif Rust pour les graphes de citations, les références canoniques, les concepts, les étiquettes, les rapports et diapositives de sujets, et la recherche vectorielle facultative | CLI `zotero-bridge`, serveur MCP, skills Library Agent intégrés et profil Hermes Librarian pour l'automatisation externe |

---

## Navigation rapide

| Je veux… | Commencer ici |
| --- | --- |
| Installer et lancer mon premier workflow | → [Démarrage rapide en 4 étapes](#démarrage-rapide-en-4-étapes) |
| Traiter des articles (digests, scores, traduction, lecture approfondie) | → [Workflows essentiels](#workflows-essentiels) · [Catalogue complet des workflows officiels](#catalogue-complet-des-workflows-officiels) |
| Construire des graphes de citations, des concepts, la recherche vectorielle et des revues de sujets | → [Synthesis Workbench](#synthesis-workbench) |
| Discuter avec des agents de ma bibliothèque dans Zotero | → [Espace de travail Assistant et barre latérale](#espace-de-travail-assistant-et-barre-latérale) |
| Connecter des agents externes (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP et agents externes](#host-bridge-mcp-et-agents-externes) |
| Comparer les moteurs d'agents et les coûts en tokens | → [Moteurs IA et coûts](#moteurs-ia-et-coûts) |
| Comprendre l'architecture ou contribuer | → [Vue d'ensemble de l'architecture](#vue-densemble-de-larchitecture) · [Documentation développeur](#documentation-développeur) |
| Lire le manuel utilisateur complet (9 langues) | → [Site de documentation](https://leike0813.github.io/zotero-agents/) |

---

## Installation et configuration requise

### Configuration requise

- [Zotero 7, 9 ou 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Agent intégré (recommandé)** : utilisez un forfait ChatGPT ou une clé API de service de modèles directement dans Zotero ; aucun CLI d'agent local ni service backend séparé n'est nécessaire
- **Backend ACP (facultatif)** : tout CLI d'agent compatible ACP installé localement, ou Node.js/npm pour les presets lancés via `npx`
- **Backend Skill-Runner (facultatif)** : une instance [Skill-Runner](https://github.com/leike0813/Skill-Runner) en cours d'exécution (Docker recommandé)
- **Analyse PDF MinerU (facultatif)** : un jeton d'API [MinerU](https://mineru.net) (ou un point de terminaison HTTP compatible auto-hébergé)

> **Prise en charge des versions de Zotero :** le manifeste de production cible Zotero 7 à 10. Les contrôles automatisés sur hôte réel vérifient des versions représentatives figées — **7.0.32**, **9.0.6** et **10.0.1** — sous Windows x64 et Linux x64. macOS Intel et Apple Silicon exécutent des smoke checks Zotero 10 sur XPI formel comme preuves non bloquantes. Les contrôles par version représentative vérifient ces builds exacts plutôt que chaque version corrective historique.
>
> Le manifeste de développement accepte Zotero 11. Les essais sur 11.0.1 restent à faire. L’extension publiée et les workflows officiels nécessitent encore Zotero 10 ou une version antérieure.

### Types de backend

| Type de backend | Recommandation | Cas d'usage | Configuration |
| --- | --- | --- | --- |
| **Agent intégré** | 🥇 Premier choix | Connectez un forfait ChatGPT ou une clé API dans Zotero et utilisez-le pour le chat et les workflows compatibles sans installer de CLI locale | Paramètres → Zotero Agents → **Ouvrir les paramètres de l’agent intégré** (ou Gestionnaire de backend → Built-in Agent) |
| **ACP** | Option externe | Connexion directe aux CLI d'agents locaux via **38 presets intégrés** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor, etc.), avec cache `npx` géré et environnements isolés en option | Gestionnaire de backend → ACP → **Ajouter depuis un preset** |
| **Skill-Runner (Docker)** | Option externe persistante | Service d'arrière-plan persistant, découplé du cycle de vie de Zotero ; prend en charge le partage sur le réseau local | Déployer via Docker Compose, puis ajouter l'URL de base dans le Gestionnaire de backend |
| **Skill-Runner (local en un clic)** | Solution locale de repli | Démarre et s'arrête avec Zotero ; fermer Zotero met fin aux tâches en cours | Déploiement en un clic dans les préférences |

> L'agent intégré utilise votre forfait ChatGPT ou votre clé API ; les règles d'utilisation du fournisseur s'appliquent. Deux types de backend supplémentaires ne demandent qu'une configuration minimale, voire nulle : **Generic HTTP** (utilisé par les workflows d'API HTTP comme **MinerU**, avec un preset intégré `MinerU Official`) et **Pass-Through** (opérations purement locales comme l'export/import de notes, le transfert de bundles et l'audit des étiquettes).

---

## Démarrage rapide en 4 étapes

### 1️⃣ Installer le plugin

Téléchargez le fichier `.xpi` depuis les [Releases](https://github.com/leike0813/zotero-agents/releases) → Zotero `Outils` → `Modules complémentaires` → ⚙️ → `Installer un module complémentaire depuis le fichier…` → redémarrez Zotero.

### 2️⃣ Installer les packages de workflows officiels

Le plugin se présente comme un shell d'exécution sans logique métier codée en dur. Installez le package de contenu officiel juste après la configuration :

- Clic droit sur n'importe quel élément dans Zotero → `Zotero Agents` → **Installer le package Workflow officiel**
- Ou installez/mettez à jour à tout moment depuis `Zotero → Paramètres → Zotero Agents`

Les packages officiels sont distribués indépendamment sur trois canaux de publication (`stable` / `beta` / `dev`), et le plugin vérifie automatiquement les mises à jour de packages au démarrage.

### 3️⃣ Configurer un backend

**Option A — Agent intégré (recommandé)**

Ouvrez `Zotero → Paramètres → Zotero Agents` → **Ouvrir les paramètres de l’agent intégré** (ou `Outils → Gestionnaire de backend → Built-in Agent`). Choisissez **Utiliser un forfait ChatGPT** puis terminez la connexion dans le navigateur et la confirmation du forfait, ou choisissez **Utiliser une clé API de service de modèles**, sélectionnez le service et enregistrez la clé API. Ajoutez un modèle si nécessaire, choisissez le modèle par défaut pour les conversations et les Skill Runs, puis fermez les paramètres. Aucun CLI d’agent local n’est requis.

**Option B — Connecter un agent ACP externe**

Ouvrez `Outils` → `Gestionnaire de backend` → onglet **ACP** → **Ajouter depuis un preset** → choisissez votre agent (par exemple OpenCode, Codex, Claude Code, Gemini CLI ou Kilo Code) → activez si besoin `Use npx` ou `Isolated environment` → **Enregistrer**.

**Option C — Configurer MinerU pour PDF → Markdown (facultatif, recommandé)**

Inscrivez-vous sur [mineru.net](https://mineru.net) pour obtenir un jeton d'API → `Outils` → `Gestionnaire de backend` → onglet **Generic HTTP** → **Ajouter un profil Generic HTTP depuis un preset** → sélectionnez `MinerU Official` → collez votre jeton → **Enregistrer**.

**Option D — Skill-Runner Docker (pour une exécution d'arrière-plan persistante)**

Suivez le [guide de déploiement Docker persistant](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment), puis ajoutez l'URL de base de l'instance sous l'onglet **SkillRunner** du Gestionnaire de backend.

### 4️⃣ Démarrer votre première conversation et votre premier workflow

Ouvrez la barre latérale depuis la barre d’outils ou `Outils → Ouvrir la barre latérale`, restez dans **Conversations** et interrogez **Zotero Agent** sur l’élément courant ou votre bibliothèque. Si aucun modèle utilisable n’est configuré, cliquez sur **Configurer** pour ouvrir les paramètres de l’agent intégré.

Ensuite, faites un clic droit sur un article (ou sa pièce jointe Markdown) → `Zotero Agents` → **Analyse de littérature**. Avant d’envoyer, vérifiez le backend et le modèle dans les paramètres d’exécution. Si aucun backend n’a été choisi explicitement, les workflows compatibles avec l’agent intégré le privilégient lorsqu’un modèle utilisable est disponible ; les backends externes enregistrés ou choisis explicitement restent disponibles. Sans modèle utilisable, ouvrez les paramètres depuis le workflow puis revenez sans perdre votre brouillon. À la fin, quatre notes structurées apparaissent sous l’élément : **Digest**, **Références**, **Analyse des citations** et **Score de littérature**.

> Parcours d'accueil complet : [Guide de démarrage](https://leike0813.github.io/zotero-agents/getting-started).

---

## Workflows essentiels

Workflows du quotidien déclenchés depuis le menu contextuel de Zotero ou le Dashboard :

| Workflow | Ce qu'il fait | Déclencheur |
| --- | --- | --- |
| **Analyse de littérature** ⭐ | Génère les notes **Digest**, **Références**, **Analyse des citations** et **Score de littérature** ; peut enchaîner sur le Régulateur d'étiquettes | Clic droit sur l'article / `.md` → `Analyse de littérature` |
| **Explicateur de littérature** | Questions-réponses multi-tours sur un article, appuyées sur des preuves sources, des citations en ligne et des indicateurs d'incertitude explicites ; enregistre des notes d'étude sur demande | Clic droit sur l'article → `Explicateur de littérature` |
| **Lecture approfondie de la littérature** | Produit un document HTML interactif autonome de lecture attentive avec analyse par section, concepts, citations et enrichissement facultatif par la bibliothèque | Clic droit sur l'article → `Lecture approfondie` |
| **Traduction de littérature** | Traduit les articles académiques avec contrôle du glossaire et contrôles qualité, tout en préservant la structure | Clic droit sur l'article → `Traduction de littérature` |
| **Curation des métadonnées de littérature** | Audite et répare les métadonnées bibliographiques à partir d'identifiants et de preuves issues de la recherche savante | Clic droit sur l'élément → `Curation des métadonnées de littérature` |
| **Recherche et importation de littérature** | Recherche dans les sources savantes, filtre les candidats avec votre revue et importe les articles approuvés dans Zotero | Dashboard → `Recherche et importation de littérature` |
| **Initialiseur / Régulateur / Auditeur d'étiquettes** | Construit un vocabulaire d'étiquettes contrôlé, infère/normalise les étiquettes par élément et audite la conformité des étiquettes à l'échelle de la bibliothèque | Dashboard / Clic droit sur l'élément |
| **Planificateur de sujets et synthèse de sujet** | Planifie les sujets de la bibliothèque de façon incrémentale, exécute le pipeline de synthèse en 3 étapes (Préparer → Enrichissement central → Finaliser) et met à jour les sujets à mesure que les articles changent | Dashboard → `Planificateur de sujets` / `Créer` ou `Mettre à jour la synthèse de sujet` |
| **Cadrage de la littérature du manuscrit et dossier de recherche** | Génère des brouillons LaTeX d'Introduction / Related Work ou exporte un package de recherche portable de rapports, sources et preuves | Dashboard → `Cadrage de la littérature du manuscrit` / `Exporter le dossier de recherche` |
| **Analyse PDF MinerU** | Convertit les pièces jointes PDF en Markdown structuré + images extraites | Clic droit sur le PDF → `MinerU` |
| **Transfert de notes et de bundles bibliographiques** | Exporte/importe des notes Markdown modifiables ou déplace des éléments parents complets, pièces jointes, notes et payloads entre instances Zotero via ZIP | Clic droit sur les éléments / Menu Workflow |

> **À propos des notes générées :** les notes d'analyse de littérature sont rendues à partir de payloads structurés stockés aux côtés de l'élément. Modifier directement le HTML de la note ne met pas à jour le payload sous-jacent — utilisez **Exporter les notes** → modifier le Markdown → **Importer les notes** pour garder les deux synchronisés.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Note Digest" width="100%" /><br/><sub>Digest — Résumé de l'article</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="Note Références" width="100%" /><br/><sub>Références — Bibliographie</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Note d'analyse des citations" width="100%" /><br/><sub>Analyse des citations — Aperçu des citations</sub></td>
</tr>
</table>
</p>

---

## Flux de recherche recommandé

Pour passer de PDF bruts à une revue structurée, exécutez les étapes dans l'ordre :

### 1. Définir votre vocabulaire contrôlé

Commencez par **Initialiseur d'étiquettes** afin que les analyses suivantes projettent les articles sur une taxonomie cohérente :

```text
Dashboard → Initialiseur d'étiquettes → Définir interactivement le vocabulaire d'étiquettes de votre domaine avec l'agent
```

### 2. Importer, nettoyer et analyser les articles

**Analyse de littérature** construit les artefacts structurés qui alimentent toutes les fonctionnalités de synthèse en aval :

```text
Ajouter des PDF (ou découverte par lots via Recherche et importation de littérature)
  → Clic droit sur les éléments → Curation des métadonnées de littérature (nettoyage facultatif des métadonnées)
  → Clic droit sur le PDF → MinerU (PDF → Markdown pour une meilleure qualité d'extraction)
  → Clic droit sur l'article → Analyse de littérature
     ├── Digest + Références + Analyse des citations + Score de littérature
     └── Le Régulateur d'étiquettes s'exécute automatiquement lorsqu'il est activé
```

### 3. Résoudre les citations et construire le graphe de citations

Une fois un lot d'articles analysé :

```text
Synthesis Workbench → Index
  → Actualiser le sidecar de références et lancer la correspondance avancée (déduplication des citations)
  → Ouvrir Révision pour approuver ou rejeter les correspondances incertaines, puis appliquer les décisions
  → Ouvrir Graphe pour inspecter le réseau de citations, le PageRank et les scores de frontière
```

### 4. Planifier et synthétiser les sujets

Organisez votre corpus analysé en sujets et générez des rapports de synthèse approfondis :

```text
Dashboard → Planificateur de sujets (facultatif : regrouper la bibliothèque en sujets planifiés et relations de graphe de sujets)
  → Dashboard → Créer une synthèse de sujet (ou Mettre à jour la synthèse de sujet à l'arrivée de nouveaux articles)
  → L'agent exécute Préparer → Enrichissement central → Finaliser
  → Ouvrir Synthesis Workbench → Sujets → Topic Reader / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Synthèse de sujet — page Aperçu" width="640" />
</p>

### 5. Rédiger ou packager les résultats de recherche

```text
Sélectionner les articles analysés et les sujets
  → Dashboard → Cadrage de la littérature du manuscrit → Générer des brouillons LaTeX d'Introduction et Related Work
  → Ou lancer Exporter le dossier de recherche → Exporter un bundle autonome de rapports, métadonnées et preuves sources
```

### Autres scénarios

<details>
<summary><b>Poser des questions approfondies sur un article — Explicateur de littérature</b></summary>

Clic droit sur un article → `Explicateur de littérature`. La barre latérale ouvre une session interactive dont les réponses s'appuient sur des preuves sources avec des indicateurs d'incertitude explicites. Demandez à l'agent d'enregistrer la session sous forme de note d'étude lorsque vous avez terminé.

</details>

<details>
<summary><b>Discuter librement avec le contexte vivant de la bibliothèque — Chat ACP</b></summary>

Sélectionnez un ou plusieurs éléments → ouvrez l'onglet **Chat ACP** de la barre latérale → choisissez un backend ACP et un modèle configurés → posez vos questions sur les éléments sélectionnés ou sur l'ensemble de la bibliothèque. Host Bridge fournit automatiquement un contexte structuré.

</details>

<details>
<summary><b>Recherche sémantique et hybride dans les articles et les sujets — Recherche vectorielle</b></summary>

Configurez un fournisseur d'embeddings dans `Paramètres → Zotero Agents` (6 protocoles, 13 presets, y compris des services compatibles OpenAI et des modèles Qwen3 locaux) → ouvrez `Synthesis Workbench → Recherche vectorielle` → construisez l'index vectoriel et recherchez sémantiquement des articles ou des sections de sujets.

</details>

<details>
<summary><b>Curer des collections et auditer la conformité des étiquettes</b></summary>

Utilisez **Collecteur de collection** pour faire correspondre les articles de la bibliothèque à la portée sémantique d'une collection avec revue humaine, et lancez **Auditeur d'étiquettes** à tout moment pour inspecter la conformité du vocabulaire dans votre bibliothèque sans modifier les métadonnées.

</details>

---

## Catalogue complet des workflows officiels

<details>
<summary>Développer les 21 workflows officiels + Debug Probe</summary>

Les workflows utilisant le contrat Skill-Runner peuvent s'exécuter sur les **backends Agent intégré, ACP ou Skill-Runner** — choisissez le backend, le modèle et le mode dans les paramètres d'exécution du workflow avant de soumettre. La colonne « Backend » ci-dessous indique les options externes de chaque workflow.

### Traitement de la littérature

| Workflow | Backend | Description |
| --- | --- | --- |
| **Analyse de littérature** ⭐ | `ACP / Skill-Runner` | Génère les notes Digest, Références, Analyse des citations et Score de littérature ; peut enchaîner sur le Régulateur d'étiquettes |
| **Explicateur de littérature** | `ACP / Skill-Runner` | Questions-réponses multi-tours avec état, vérification des preuves et génération de notes d'étude |
| **Lecture approfondie de la littérature** | `ACP / Skill-Runner` | Produit un document HTML interactif autonome de lecture attentive avec concepts, citations et enrichissement facultatif par la bibliothèque |
| **Traduction de littérature** | `ACP / Skill-Runner` | Traduit la littérature académique avec gestion du glossaire et préservation de la structure |
| **Curation des métadonnées de littérature** | `ACP / Skill-Runner` | Audite et répare les métadonnées bibliographiques à partir d'identifiants et de preuves de recherche savante |
| **Recherche et importation de littérature** | `ACP / Skill-Runner` | Recherche dans les sources savantes, examine les candidats, documente les articles approuvés et les importe dans Zotero |
| **MinerU** | `Generic HTTP` | Convertit les pièces jointes PDF en Markdown structuré et en artefacts d'images |

### Synthèse et rédaction

| Workflow | Backend | Description |
| --- | --- | --- |
| **Planificateur de sujets** | `ACP / Skill-Runner` | Organise incrémentalement la littérature de la bibliothèque en sujets planifiés et relations de graphe de sujets |
| **Créer une synthèse de sujet** | `ACP / Skill-Runner` | Séquence en 3 étapes (Préparer → Enrichissement central → Finaliser) créant une synthèse de sujet structurée |
| **Mettre à jour la synthèse de sujet** | `ACP / Skill-Runner` | Met à jour de façon incrémentale une synthèse de sujet existante à partir de la portée actuelle et des changements de la bibliothèque |
| **Cadrage de la littérature du manuscrit** | `ACP / Skill-Runner` | Génère interactivement des brouillons LaTeX d'Introduction et Related Work à partir des sujets et preuves sélectionnés |
| **Exporter le dossier de recherche** | `ACP / Skill-Runner` | Assemble un package de recherche portable avec rapports de sujets, métadonnées, sources centrales et payloads d'analyse |

### Curation et utilitaires

| Workflow | Backend | Description |
| --- | --- | --- |
| **Initialiseur d'étiquettes** | `ACP / Skill-Runner` | Crée interactivement un vocabulaire d'étiquettes contrôlé à partir des preuves de la bibliothèque |
| **Régulateur d'étiquettes** | `ACP / Skill-Runner` | Normalise les étiquettes existantes par rapport au vocabulaire contrôlé et propose de nouvelles étiquettes à réviser |
| **Auditeur d'étiquettes** | `Pass-Through` | Audite les étiquettes de la bibliothèque par rapport au vocabulaire contrôlé sans modifier les métadonnées |
| **Collecteur de collection** | `ACP / Skill-Runner` | Trouve les articles de la bibliothèque correspondant au sens d'une collection et ajoute les correspondances approuvées à cette collection |
| **Ajouter une image représentative du digest** | `Pass-Through` | Choisit une image dans la littérature analysée et l'attache comme figure représentative du digest |
| **Exporter les notes** | `Pass-Through` | Exporte les notes d'analyse Zotero générées vers des fichiers Markdown externes modifiables |
| **Importer les notes** | `Pass-Through` | Importe les fichiers d'analyse externes modifiés et met à jour (upsert) leurs notes Zotero générées |
| **Exporter le bundle bibliographique** | `Pass-Through` | Exporte les éléments parents, collections ou bibliothèques sélectionnés avec leurs graphes enfants et payloads dans un ZIP portable |
| **Importer le bundle bibliographique** | `Pass-Through` | Valide un ZIP de bundle bibliographique et réconcilie ses éléments, pièces jointes et notes dans la bibliothèque cible |

### Diagnostics

| Workflow | Backend | Description |
| --- | --- | --- |
| **Debug Probe** | Multiple | Suite de sondes de diagnostic vérifiant les passations de séquence, les contrats d'application, les choix interactifs, la Host Queue et la connectivité Host Bridge |

</details>

---

## Synthesis Workbench

Les workflows de base vous aident à analyser des articles individuels ; **Synthesis Workbench** organise ces sorties en une couche de connaissances persistante et interrogeable.

En interne, Synthesis s'exécute sur un **sidecar natif Rust** embarqué directement dans le XPI universel pour sept plateformes. Les opérations lourdes — scans de références, reconstructions de graphes, indexation vectorielle et synchronisation WebDAV — s'exécutent hors du thread UI de Zotero sous forme d'**opérations de maintenance publiques** durables, avec progression explicite, annulation, nouvelle tentative et contrôles de récupération. Après un redémarrage, le travail en attente attend une reprise explicite au lieu de rejouer aveuglément des effets externes.

Le Workbench s'ouvre comme un onglet d'espace de travail complet avec **8 surfaces de navigation** plus le **Topic Reader** :

| Surface | Fonction |
| --- | --- |
| **Accueil** | Aperçu de la bibliothèque : cartes d'analyse, état de synchronisation et de maintenance, résumé de révision et sujets actifs |
| **Sujets** | Gestion des sujets (créer / mettre à jour / parcourir / rechercher) en vues graphe, grille et liste |
| **Concepts** | Base de connaissances conceptuelle à quatre couches (concept / sens / alias / relation), superposable aux graphes de sujets et au Topic Reader |
| **Graphe** | Visualisation du graphe de citations (dispositions force-directed / radiale / par composantes) avec filtrage par sujet, métriques de centralité/frontière et export HTML autonome |
| **Index** | Index canonique des références : registre des articles, liaisons de citations, recherche globale, fusion/déduplication/redirection |
| **Recherche vectorielle** | Recherche sémantique et hybride facultative dans les articles et les sections de sujets, appuyée par des connexions d'embedding configurables (6 protocoles, 13 presets, y compris des modèles Qwen3 locaux) |
| **Étiquettes** | Gestion du vocabulaire d'étiquettes contrôlé et approbation des propositions d'étiquettes par IA (Promouvoir / Rejeter) |
| **Révision** | File de révision unifiée pour les correspondances de citations, les propositions de concepts et les relations de graphe de sujets (accepter / rejeter / appliquer par lots) |

Ouvrir un sujet donne accès au **Topic Reader**, qui propose 8 sections structurées (*Aperçu*, *Taxonomie*, *Revendications*, *Comparer*, *Directions futures*, *Couverture*, *Références*, *Rapport*), un mode de présentation **Topic Slides** et des **exports HTML / Slides autonomes** pour partager hors de Zotero.

Le Workbench inclut aussi la **synchronisation durable de bundles WebDAV**, qui échange des actifs structurés déterministes (vocabulaires d'étiquettes, synthèses de sujets, bases de connaissances conceptuelles, liaisons approuvées) entre appareils sans répliquer la base SQLite active.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Accueil de Synthesis Workbench" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Graphe de citations" width="100%" /></td>
</tr>
</table>

---

## Espace de travail Assistant et barre latérale

Collaborez avec les agents sans quitter Zotero grâce à trois modes d'interaction unifiés, avec un **sélecteur de modèles groupé avec recherche intégrée et favoris par backend**, un **mode d'exécution silencieux**, des en-têtes de statut repliables et des approbations structurées des permissions d'écriture :

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="Chat ACP" width="100%" /><br/><sub>💬 Chat ACP — Conversation persistante avec le contexte vivant de la bibliothèque</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — Exécutions de workflows d'agents locales de bout en bout avec transcripts et approbations</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Surveiller et interagir avec les exécutions Skill-Runner hébergées</sub></td>
</tr>
</table>

---

## Host Bridge, MCP et agents externes

Au démarrage de Zotero, le plugin héberge un service local **Host Bridge** afin que des agents externes (Codex, OpenCode, Claude Code, Hermes, scripts personnalisés ou runners d'automatisation) puissent lire votre bibliothèque, interroger les index Synthesis et déclencher des workflows en toute sécurité.

| Capacité | Description |
| --- | --- |
| **Accès à la bibliothèque et au texte intégral** | Lire les éléments, notes, pièces jointes, étiquettes, collections, recherche lexicale et acquisition autorisée de texte intégral |
| **Contrôle des workflows et de la file d'attente** | Découvrir, valider, déclencher et surveiller les workflows Zotero via la Host Queue native |
| **Requêtes Synthesis** | Interroger les graphes de citations, références canoniques, concepts, sujets, étiquettes et preuves lexicales/sémantiques |
| **Serveur MCP** | Serveur MCP intégré reflétant **100 capacités publiques** sous forme d'outils structurés pour les clients ACP et MCP |
| **CLI native (`zotero-bridge`)** | **146 sous-commandes** livrées sous forme de binaires Rust précompilés pour 7 plateformes (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Sécurité locale** | Authentification par jeton + approbation des écritures côté Zotero + handles à portée limitée ; votre bibliothèque reste locale |

```mermaid
graph TD
    Agent([Agents externes <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (Jeton + approbation)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Processus hôte Zotero]
        HB --> API[API bibliothèque et file d'attente <br/> éléments / notes / pièces jointes / workflows]
        HB --> Synth[Sidecar natif Synthesis <br/> graphe / références / concepts / sujets / recherche]
        HB --> MCP[Serveur MCP <br/> 100 capacités publiques reflétées]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Trois couches de surfaces pour les agents

Host Bridge publie une architecture de skills en couches afin que les agents externes puissent s'intégrer exactement au niveau d'autonomie souhaité :

| Couche | Surface | Rôle |
| --- | --- | --- |
| **Minimale** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | CLI native `zotero-bridge` + contrats de commandes hors ligne lisibles par machine (`surface describe` / `surface search`) |
| **Générique** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Six skills de tâches intégrés au XPI (coordinateur `library-agent` + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Hébergée** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Profil Hermes résident avec cache/journal local, surveillance des exécutions suivies, notifications et maintenance planifiée |

---

## Moteur de workflows enfichable

Le plugin lui-même est un **shell d'exécution générique** — tous les workflows métier sont livrés dans des packages externes :

- **Packages de contenu découplés** : installez et mettez à jour les workflows officiels sur les canaux `stable`, `beta` et `dev` sans attendre une version du plugin
- **Manifestes et hooks déclaratifs** : définissez les métadonnées, paramètres, règles `validateSelection`, hooks `preflight`, `buildRequest` et `applyResult` dans `workflow.json` + modules JS légers
- **Orchestration de séquences** : enchaînez plusieurs skills avec passation de fichiers, isolation de l'espace de travail et récupération
- **Routage multi-backend** : exécutez le même workflow conforme au contrat Skill-Runner sur l’agent intégré, ACP ou Skill-Runner, aux côtés des workflows Generic HTTP et Pass-Through
- **Localisation en 11 langues** : l'UI intégrée et les packages de workflows officiels sont livrés en `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT` et `ru-RU`

> Guide des workflows personnalisés : [Documentation des workflows personnalisés](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Lecteur Markdown intégré

**Double-cliquez sur n'importe quelle pièce jointe `.md`** dans Zotero pour la lire directement dans Zotero sans passer par un éditeur externe.

| Fonctionnalité | Description |
| --- | --- |
| **Navigation par plan** | Analyse la hiérarchie des titres (`h1`–`h4`) et la transforme en plan cliquable dans la barre latérale gauche |
| **Recherche plein texte** | Recherche par mot-clé avec correspondances surlignées |
| **Formules mathématiques** | Rendu KaTeX des équations LaTeX en ligne et en bloc |
| **Coloration syntaxique** | Coloration syntaxique `highlight.js` pour les principaux langages |
| **Contrôles de lecture** | Taille de police ajustable (`12px`–`24px`) et bascule entre largeur étroite (`860px`) et large (`1160px`) |
| **Actions rapides** | Copier la source Markdown ou le chemin du fichier, ou ouvrir dans l'application par défaut du système |
| **Thème automatique** | Suit automatiquement les thèmes clair et sombre de Zotero |

Rendu via `markdown-it` avec assainissement HTML. Vous pouvez désactiver le lecteur intégré à tout moment dans les préférences pour revenir à l'ouvreur par défaut du système.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Lecteur Markdown intégré" width="640" />
</p>

---

## Moteurs IA et coûts

Zotero Agents ne vous enferme chez aucun fournisseur de modèles. Utilisez l’agent intégré avec un forfait ChatGPT ou une clé API de service de modèles directement dans Zotero, ou connectez votre propre abonnement d'agent, Coding Plan, niveau gratuit ou clé API via un backend externe — **sans intermédiaire et sans marge sur les tokens**. Le Gestionnaire de backend inclut **38 presets ACP intégrés** couvrant les principaux agents de codage et CLI.

### Vous vous souciez du coût des tokens ?

Chaque skill officiel est conçu avec des contrats structurés et des étapes de vérification afin que **des modèles plus petits ou déployés localement produisent tout de même des résultats fiables**. Vous n'avez pas besoin du modèle de pointe le plus cher pour le traitement courant des articles.

### Référence des coûts

| Option | Coût | Description |
| --- | --- | --- |
| **Kilo Code Auto Free** | Gratuit | Le mode Auto Free intégré route chaque requête vers un modèle gratuit disponible, sans clé API requise |
| **OpenCode Zen / OpenRouter Free** | Gratuit | Modèles gratuits intégrés dans OpenCode Zen ou modèles du niveau gratuit via OpenRouter (débit limité, coût nul) |
| **DeepSeek V4 Flash** | ~￥2 / article | Paiement à l'usage ; une exécution complète d'Analyse de littérature coûte moins de ￥2 par article |
| **Coding Plan** | Prix mensuel fixe | Les Coding Plans à l'usage (p. ex. Bailian, Zhipu) invoqués via les agents de codage rendent le traitement par lots peu coûteux |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | 10 $/mois (5 $ le premier mois) | Quota DeepSeek V4 Flash à haut volume ; s'abonner via [ce lien](https://opencode.ai/go?ref=SZDFT9GZKW) accorde 5 $ de crédit à vous et à l'auteur |

### Limites du niveau gratuit

| Limite | Ce à quoi s'attendre |
| --- | --- |
| **Limitation de débit** | Étranglement à environ 5–20 requêtes/minute selon la charge du fournisseur ; les exécutions par lots ralentissent en conséquence |
| **Concurrence** | Généralement limitée à une seule requête simultanée ; des workflows simultanés peuvent faire la queue ou échouer |
| **Disponibilité des modèles** | Les pools gratuits peuvent s'épuiser aux heures de pointe (`model unavailable` / `capacity exceeded`) |
| **Rotation des modèles** | Les fournisseurs peuvent changer les modèles sous-jacents sans préavis, ce qui fait varier la qualité d'une exécution à l'autre |
| **Aucun SLA** | Les points de terminaison gratuits n'offrent aucune garantie de disponibilité |

> Pour un traitement par lots fiable, un plan payant peu coûteux (OpenCode Go ou un Coding Plan) est généralement rentabilisé par le temps gagné.

### Comparaison des moteurs populaires

| Moteur | Idéal pour | Coût | Recommandation |
| --- | --- | --- | --- |
| **Codex** | Bon équilibre entre vitesse et qualité analytique, avec affichage du flux de réflexion | Niveau gratuit (limité) / Payant | ⭐⭐⭐ Premier choix |
| **Kilo Code** | Mode Auto Free intégré et configuration isolée XDG ; prend aussi en charge les clés API payantes | **Gratuit** (Auto Free) / Payant | ⭐⭐⭐ Meilleure option gratuite |
| **OpenCode** | Fortes performances en littérature avec Qwen3.5-Plus / Kimi-K2.5 / GLM-5 ; prend en charge le niveau gratuit Zen, OpenRouter et [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Gratuit (Zen / OpenRouter) ou coût faible (Go) | ⭐⭐⭐ Fortement recommandé |
| **Qwen Code** | Utilisateurs de l'écosystème Alibaba associés au Bailian Coding Plan | Selon le plan | ⭐⭐ Facultatif |
| **Gemini CLI** | Tâches légères ou exploratoires | Niveau gratuit disponible | ⭐ Général |
| **Claude Code** | Grande fidélité au suivi des instructions, plus lent et plus coûteux pour les gros lots | Payant | Selon les besoins |

> Consultez la [Configuration du backend ACP](https://leike0813.github.io/zotero-agents/backends/acp) pour les 38 presets et le [Système de moteurs Skill-Runner](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) pour la configuration d'un moteur hébergé.

---

## Vue d'ensemble de l'architecture

<details>
<summary>Développer le diagramme d'architecture</summary>

```mermaid
flowchart TD
    Trigger([Utilisateur / déclencheur externe : Menu · Dashboard · barre latérale · Host Bridge]) --> Context[Contexte de sélection]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Moteur de workflows]

    subgraph Metadata [Packages de contenu découplés]
        Manifest[workflow.json + scripts de hooks]
        Config[Routage des backends : Agent intégré · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Registre des fournisseurs] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Résoudre le fournisseur]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(File de tâches <br/> FIFO + contrôle de concurrence)]

    Queue --> RunType{Type d'exécution}
    RunType -->|Single| Single[Exécution unique]
    RunType -->|Sequence| Seq[Exécution en séquence]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Gestionnaires hôtes Zotero <br/> Notes · Étiquettes · Pièces jointes · Éléments]
    Pass --> Handlers

    Handlers --> Sidecar[Sidecar natif Rust Synthesis <br/> SQLite · graphe de citations · sujets · index vectoriel]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Principe de conception :** la bibliothèque Zotero reste la source de vérité pour les faits bibliographiques ; les packages de workflows déclarent la logique métier ; le plugin orchestre l'exécution et les approbations ; le sidecar Rust embarqué assure la persistance Synthesis et les calculs lourds.

</details>

---

## Périmètre actuel et notes

| Domaine | État actuel |
| --- | --- |
| **Matrice de plateformes Zotero** | La CI bloquante sur hôtes réels couvre Zotero 7.0.32, 9.0.6 et 10.0.1 sous Windows x64 et Linux x64 ; sous macOS Intel/Apple Silicon, Zotero 10 exécute des smoke checks XPI formels comme preuve non bloquante |
| **Recherche vectorielle (facultative)** | La configuration des embeddings (6 protocoles, 13 presets), l'index vectoriel local et la recherche hybride sont implémentés et désactivés tant qu'ils ne sont pas configurés ; les benchmarks de fournisseurs en conditions réelles et les profils de latence sur disque froid pour les grandes bibliothèques sont encore en cours de collecte |
| **Synchronisation WebDAV** | Échange des actifs durables déterministes sans copier les fichiers SQLite actifs ; une synchronisation manuelle avec sauvegardes locales périodiques de `<Zotero Data>/zotero-agents/` est recommandée |
| **Bibliothèques à grande échelle** | Le déport de charge vers le sidecar Rust maintient l'UI réactive, tandis que le réglage formel des benchmarks à plus de 10k éléments se poursuit |

> Vous avez trouvé un bug ou un cas limite ? Ouvrez une issue sur [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Documentation développeur

<details>
<summary>Développer le guide de développement local et l'index de documentation</summary>

### Prérequis

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Chaîne d'outils Rust** (requise pour compiler localement le sidecar Synthesis, la CLI `zotero-bridge` ou le pont ACP WebSocket Windows)
- Installation locale de Zotero configurée dans `.env` (pour le développement sur hôte réel et les tests E2E Zotero)

### Commandes courantes

```bash
npm install               # Installer les dépendances du workspace
npm start                 # Serveur de dev avec watch + Mock Skill-Runner auto-géré + lancement de Zotero
npm run start:direct      # Lancer Zotero avec le plugin compilé directement (sans watch/mock)
npm run harness:ui        # Harnais UI navigateur en lecture seule (http://127.0.0.1:5177, Zotero non requis)
npm run lint:check        # Vérification Prettier + ESLint
npm run test:node         # Tests unitaires et de contrat Node fragmentés (boucle locale rapide)
npm run test:lite         # Régression Zotero lite réelle (core / ui / workflow)
npm run test:full         # Régression Zotero complète + E2E système
npm test                  # Contrôle de routine complet (gouvernance + native stage1 + Node + Rust + Zotero full/E2E)
npm run build             # Vérifications de fraîcheur + docs d'aide + build plugin/XPI + typechecks
```

Voir `scriptComments` dans [package.json](package.json) pour le catalogue complet des commandes groupées (commandes mainteneur d'abord, puis scripts agent/interne).

### Index de la documentation

| Document | Description |
| --- | --- |
| [Flux d'architecture](docs/architecture-flow.md) | Aperçu du pipeline d'exécution de bout en bout |
| [Guide de développement](docs/dev_guide.md) | Modules de base, modèle de configuration et chaîne d'exécution |
| [Composants de workflow](docs/components/workflows.md) | Schéma de manifeste, hooks, `validateSelection`, sémantique d'exécution |
| [Composants de fournisseur](docs/components/providers.md) | Contrats de fournisseur et types de requêtes |
| [Presets de backend ACP](docs/components/acp-backend-presets.md) | 38 presets ACP, cache `npx` géré et règles d'isolation |
| [Manuel de la CLI Host Bridge](docs/host-bridge-cli.md) | Connexion, commandes, handles, approbations et protocole |
| [Surfaces d'agents Host Bridge](docs/components/host-bridge-agent-surfaces.md) | Architecture en trois couches pour les agents et gouvernance |
| [Couche Synthesis](docs/synthesis-layer/README.md) | Sidecar natif Rust, modèle de domaine, graphe de citations, concepts, recherche vectorielle, WebDAV |
| [Framework de tests](docs/testing-framework.md) | Suites bi-runtime, fragments Node, sondes de stress profondes, contrôles CI |
| [Guide Zotero E2E](docs/dev/zotero-e2e.md) | Configuration E2E sur hôte réel, tests de stress et diagnostics de crash natifs |

</details>

---

## Documentation utilisateur

Le manuel utilisateur complet est hébergé sur [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (disponible en 9 langues).

Il couvre l'installation, les packages officiels de contenu, la configuration des backends Agent intégré / ACP / Skill-Runner / Generic HTTP, le Gestionnaire de backend, chaque workflow officiel, le Dashboard, la barre latérale Assistant, Synthesis Workbench, la recherche vectorielle, la synchronisation WebDAV, Host Bridge / MCP / Hermes Librarian, les préférences et le développement de workflows personnalisés.

---

## Licence

[AGPL-3.0-or-later](LICENSE)

## Remerciements

- Construit sur [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Utilise [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Soutenu par l'écosystème de plugins de [@windingwind](https://github.com/windingwind)
