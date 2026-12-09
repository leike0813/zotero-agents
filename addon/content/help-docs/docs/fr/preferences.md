# Préférences

Les paramètres de Zotero Agents se trouvent dans **Zotero → Paramètres → Zotero Agents** (Windows/Linux) ou **Zotero → Préférences → Zotero Agents** (macOS).

## Paramètres des workflows

### Répertoire des workflows

- **Chemin** : Répertoire personnalisé pour stocker les workflows
- **Emplacement par défaut** : `<Zotero Data>/zotero-agents/data/workflows`
- **Analyser les workflows** : Cliquez sur le bouton pour réanalyser le répertoire et charger tous les workflows

### Répertoire des skills

- **Chemin** : Répertoire personnalisé pour stocker les packages de skills
- **Analyser** : Cliquez sur le bouton pour analyser le répertoire et charger les skills

### Packages de workflows officiels

Les workflows officiels sont distribués via des packages de contenu séparés, découplés du plugin lui-même.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Page des paramètres des workflows" title="Page des paramètres des workflows" loading="lazy" /><figcaption>Page des paramètres des workflows</figcaption></figure>

| Paramètre | Type | Description |
|-----------|------|-------------|
| **Installer les packages de workflows officiels** | bouton | Télécharger et installer le dernier package officiel depuis GitHub / Gitee |
| **Vérifier les mises à jour** | bouton | Vérifier si une nouvelle version est disponible à distance |
| **Statut** | texte | Affiche la version du package installé et les informations de canal |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="Contenu des packages de workflows officiels" title="Contenu des packages de workflows officiels" loading="lazy" /><figcaption>Contenu des packages de workflows officiels</figcaption></figure>

#### Canaux de mise à jour

Vous pouvez choisir parmi trois canaux de mise à jour :

| Canal | Description |
|-------|-------------|
| **stable** | Version stable (recommandé) |
| **beta** | Version bêta, inclut les fonctionnalités à venir |
| **dev** | Version de développement, inclut les dernières modifications expérimentales |

Après avoir changé de canal, cliquez sur **Vérifier les mises à jour** pour obtenir le dernier package de ce canal.

### Paramètres d'exécution

- **Activer les retours sur les exécutions de skills** : Lorsque cette option est activée, les exécutions de skills peuvent écrire des fichiers secondaires de retour Markdown, qui sont collectés par le panneau de retours sur les skills du tableau de bord

## Host Bridge

Un service HTTP intégré pour l'accès des outils IA externes et du CLI à la bibliothèque Zotero. Voir [Host Bridge](#doc/backends%2Fhost-bridge) pour plus de détails.

| Paramètre | Type | Description |
|-----------|------|-------------|
| **Activer le serveur MCP** | booléen | Exposer également l'interface du protocole MCP |
| **Désactiver l'approbation d'écriture** | booléen | Dangereux : contourner toutes les approbations d'écriture |
| **Activer l'accès LAN** | booléen | Autoriser l'accès LAN |
| **Port fixe** | booléen | Utiliser un port fixe au lieu d'un port aléatoire |
| **Numéro de port** | nombre | Valeur du port fixe (par défaut 26570) |
| **IP LAN** | chaîne | Spécifier manuellement l'IP annoncée (laisser vide pour la détection automatique) |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Page des paramètres Host Bridge" title="Page des paramètres Host Bridge" loading="lazy" /><figcaption>Page des paramètres Host Bridge</figcaption></figure>

Boutons d'action :

- **Démarrer/Afficher le point d'accès** : Démarrer le service et afficher l'URL du point d'accès
- **Renouveler le jeton** : Renouveler le jeton de session
- **Créer/Renouveler le jeton maître** : Générer un jeton persistant
- **Copier le jeton maître** : Copier dans le presse-papiers
- **Copier le profil CLI distant** : Obtenir la configuration de connexion distante
- **Installer le CLI** : Installer `zotero-bridge` en un clic

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Zone des actions dangereuses Host Bridge dépliée" title="Zone des actions dangereuses Host Bridge dépliée" loading="lazy" /><figcaption>Zone des actions dangereuses Host Bridge dépliée</figcaption></figure>

## Backend local SkillRunner

> ⚠️ Ce mode convient uniquement aux utilisateurs qui ne connaissent rien à l'installation d'outils d'agents et ne peuvent pas utiliser Docker. Si vous avez déjà un agent ACP ou pouvez utiliser Docker, préférez le [backend ACP](#doc/backends%2Facp) ou le [Skill-Runner déployé avec Docker](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment).

Le Skill-Runner local démarre et s'arrête avec le plugin — fermer Zotero met fin à toutes les tâches. Fonctionnalités de gestion de l'exécution :

| Fonctionnalité | Description |
|----------------|-------------|
| **Déploiement en un clic** | Télécharger et installer la dernière version de l'environnement d'exécution Skill-Runner |
| **Démarrer** | Démarrer le processus Skill-Runner local |
| **Arrêter** | Arrêter le Skill-Runner local en cours d'exécution |
| **Désinstaller** | Supprimer les fichiers d'environnement d'exécution installés |
| **Ouvrir l'interface de gestion** | Ouvrir l'interface de gestion du backend dans le plugin |
| **Ouvrir le dossier des skills** | Ouvrir le répertoire où sont stockés les fichiers de skills |
| **Actualiser le cache de modèles** | Mettre à jour le cache de liste de modèles du backend |
| **Ouvrir la console de débogage** | Consulter la sortie des journaux du backend |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="Page des paramètres du backend local SkillRunner" title="Page des paramètres du backend local SkillRunner" loading="lazy" /><figcaption>Page des paramètres du backend local SkillRunner</figcaption></figure>

## Gestionnaire de backends

Gérer tous les profils de backends :

- Regroupés par fournisseur (SkillRunner, ACP, Generic HTTP)
- Ajouter/modifier/supprimer des backends
- Chaque backend peut être configuré avec : ID, URL de base, Bearer Token, délai d'attente

## Vector Retrieval {#vector-retrieval}

Cette section configure le service d'embeddings utilisé par **Recherche vectorielle** dans Synthesis. L'onglet **Recherche vectorielle** du Workbench et cette section des préférences enregistrent leurs paramètres via le même chemin géré par le Host.

1. Dans **Connexions**, ajoutez une connexion ou sélectionnez une connexion existante, puis donnez-lui un nom descriptif. Cochez **Enable vector retrieval**.
2. Choisissez **Protocol** : compatible OpenAI, Ollama, TEI, Cohere, Voyage ou Gemini.
3. Saisissez **Service URL** et l'identifiant exact du **Model ID**. **Découvrir les modèles** peut repérer les modèles annoncés par le catalogue ; cette découverte est facultative et ses indications de dimension n'établissent pas la dimension réelle de sortie.
4. Choisissez l'authentification : aucune, **Jeton Bearer** ou **En-tête personnalisé** avec le nom de l'en-tête. La clé d'API est stockée chiffrée.
5. Dépliez **Advanced options** si nécessaire. Renseignez **Vector dimensions** uniquement pour les services qui exigent une taille de sortie explicite. Configurez **Query prefix**, **Document prefix** et les paramètres JSON `common` / `query` / `document` attendus par le modèle.
6. Dépliez **Connexions principale et de secours** pour choisir une connexion principale et ajouter des connexions de secours dans l'ordre. Celles-ci sont filtrées selon leur identité d'encodage effective avant le routage.
7. Sélectionnez **Item metadata**, **Attachment full text**, **Analysis content** et **Include topic sections**. Si vous décochez les trois cases de sources d'articles tout en gardant Topic sections, l'index ne contient que les sujets.
8. Utilisez **Save** pour enregistrer hors ligne. Aucune requête réseau n'est envoyée et aucun travail d'indexation ne démarre. Utilisez **Enregistrer et tester** pour enregistrer le brouillon et lancer la sonde synthétique requête/document.

Une sonde réussie enregistre les dimensions réelles ainsi que la configuration de requête et d'encodage testée. Une sonde échouée laisse la configuration enregistrée mais non vérifiée. Modifier le point d'accès ou l'identifiant invalide le test précédent. Modifier les préfixes ou d'autres options d'encodage effectives change l'identité de l'index et impose une reconstruction avant de pouvoir utiliser le nouvel encodage.

Les étapes suivantes se déroulent dans **Synthesis Workbench → Recherche vectorielle**. Dépliez **Détails et maintenance de l’index** pour **Créer l'index**, **Mettre à jour l'index** ou **Reconstruire l'index**, puis utilisez **Recherche sémantique** ou consultez **Contenu de l’index**. La séquence complète de création, d'entretien et d'interrogation est décrite dans [Recherche vectorielle](#doc/synthesis%2Findex-and-citation#vector-search).

## Synchronisation WebDAV

Synchronisation durable multi-appareils pour le Synthesis Workbench. Voir [Synchronisation WebDAV](#doc/synthesis%2Fwebdav-sync) pour plus de détails.

| Paramètre | Type | Par défaut | Description |
|-----------|------|------------|-------------|
| **Activer la synchronisation WebDAV** | booléen | `false` | Interrupteur principal |
| **URL de base** | chaîne | `""` | Adresse du serveur WebDAV |
| **Chemin distant** | chaîne | `"zotero-agents"` | Chemin du répertoire distant |
| **Nom d'utilisateur** | chaîne | `""` | Nom d'utilisateur WebDAV |
| **Mot de passe/Jeton** | chiffré | `""` | Mot de passe ou jeton d'application (chiffré AES-256-GCM) |
| **Synchronisation automatique** | booléen | `false` | Déclencher automatiquement la synchronisation après chaque modification |
| **Retry automatique** | booléen | `false` | Réessayer automatiquement en cas d'échec |

Boutons d'action : Enregistrer les paramètres, Enregistrer l'identifiant, Tester la connexion. Les choix en cas de conflit dépendent de l'état actuel de `allowedActions` côté serveur ; consultez la procédure de conflit sur la page [Synchronisation WebDAV](#doc/synthesis%2Fwebdav-sync#gestion-des-conflits).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="Page des paramètres de synchronisation WebDAV" title="Page des paramètres de synchronisation WebDAV" loading="lazy" /><figcaption>Page des paramètres de synchronisation WebDAV</figcaption></figure>

## Données d'exécution

Affiche le répertoire racine de persistance, l'utilisation d'exécution et les diagnostics d'intégrité :

- **Racine de persistance** : `<Zotero Data>/zotero-agents/`
- **Arbres d'état et de données** : signale l'état de la racine, de `data/`, `runtime/`, du cache, des journaux, du stockage temporaire et les problèmes d'intégrité
- **Tailles des répertoires** : affiche l'utilisation actuelle de la racine de persistance et de ses zones de diagnostic
- **Panneau de diagnostic** : détecte les problèmes du système de fichiers et de la base de données, notamment les fichiers WAL conservés et les erreurs d'intégrité

Les bases de données d'état, dont `<Zotero Data>/zotero-agents/state/synthesis.db`, et les arbres `current` des sujets appliqués servent uniquement au diagnostic dans ce panneau et ne peuvent pas être nettoyés ici.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="Page de gestion des données d&#39;exécution et de la persistance" title="Page de gestion des données d&#39;exécution et de la persistance" loading="lazy" /><figcaption>Page de gestion des données d&#39;exécution et de la persistance</figcaption></figure>

## Options générales

- **Backend par défaut** : Sélectionner l'instance de backend par défaut à utiliser
- **Démarrer automatiquement le backend local** : Démarrer automatiquement Skill-Runner lorsque Zotero démarre
- **Niveau de journalisation** : Définir le niveau de journalisation
- **Activer le lecteur Markdown intégré** : Lorsque cette option est cochée, double-cliquer sur des pièces jointes `.md` les ouvre dans le lecteur intégré ; lorsqu'elle est décochée, l'ouvreur par défaut du système est restauré (activé par défaut)

## Arbre de navigation des paramètres

```
Zotero → Paramètres → Zotero Agents
├── Paramètres des workflows
│   ├── Répertoire des workflows
│   ├── Répertoire des skills
│   ├── Packages de workflows officiels
│   └── Paramètres d'exécution
├── Host Bridge
│   ├── Démarrage/Arrêt du service
│   ├── Réseau et port
│   └── Gestion des jetons
├── Backend local SkillRunner
├── Gestionnaire de backends
├── Vector Retrieval
├── Synchronisation WebDAV
├── Données d'exécution
└── Options générales
```
