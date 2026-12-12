# Tableau de bord Home

Home est la première page affichée à l'ouverture du Synthesis Workbench. Elle résume la couverture de la bibliothèque, les services de synchronisation et de recherche sémantique, les révisions en attente et les sujets tendance.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Home Dashboard" title="Synthesis Home Dashboard" loading="lazy" /><figcaption>Synthesis Home Dashboard</figcaption></figure>

## Cartes d'aperçu de la bibliothèque

Le haut de la page affiche un ensemble de cartes statistiques montrant l'état actuel du système Synthesis :

| Métrique | Description |
|--------|-------------|
| **Articles enregistrés** | Nombre total d'articles inclus dans l'index de référence canonique |
| **Nombre de sujets** | Nombre de synthèses de sujets créées |
| **Nœuds du graphe** | Nombre total de nœuds dans le graphe de citations (articles de la bibliothèque + références externes) |
| **Arêtes du graphe** | Nombre total de relations de citation dans le graphe de citations |
| **État de la synchronisation** | État actuel de la file de synchronisation WebDAV |

Ces métriques vous aident à comprendre rapidement le niveau de structuration et la progression de la synthèse de votre bibliothèque.

## Synchronisation et recherche

Home présente des cartes distinctes pour la synchronisation WebDAV et la recherche sémantique.

### Synchronisation WebDAV

La carte de synchronisation indique l'état actuel de la file, par exemple Ready, Queued, Syncing, Paused, Disabled, conflit non résolu ou échec. **Ready** signifie qu'aucun travail de synchronisation en attente n'est connu. Cela ne prouve pas qu'une synchronisation a abouti.

Les boutons disponibles proviennent de la valeur `allowedActions` renvoyée par le serveur. Une file configurée normalement peut proposer **WebDAV Sync now**, **Pause WebDAV**, **Resume WebDAV** et, après un échec, **Retry WebDAV**. En cas de conflit sur un actif, ouvrez **Resolve conflicts** pour examiner les actifs concernés. Le détail de chaque choix figure dans la documentation de [la gestion des conflits WebDAV Sync](#doc/synthesis%2Fwebdav-sync#gestion-des-conflits).

Auto Sync et Auto Retry sont désactivés par défaut. Auto Sync attend cinq secondes après la dernière écriture canonique. Auto Retry suit un calendrier borné de 60 secondes, 5 minutes, 15 minutes et 30 minutes. Les minuteries de nouvelle tentative ne survivent pas à un redémarrage.

### Recherche sémantique

La carte **Recherche sémantique** indique si la recherche vectorielle est activée, si un index est publié, les identités active et en attente du modèle et de la dimension, l'état de publication, la progression par groupe de sources ainsi que les compteurs de couverture ou d'échec. Son lien de paramètres ouvre **Zotero → Settings → Zotero Agents → Vector Retrieval**. Le parcours complet de configuration, de création et d'interrogation figure dans [Recherche vectorielle](#doc/synthesis%2Findex-and-citation#vector-search).

## Panneau d'éléments à réviser

La page Home peut afficher un aperçu rapide des éléments en attente de révision :

| Catégorie de révision | Description |
|-----------------|-------------|
| **Correspondances de citations** | Propositions de liaison citation-notice en attente |
| **Concepts** | Suggestions de concepts, sens et alias en attente |
| **Relations du graphe de sujets** | Relations inter-sujets en attente |
| **Suggestions de balises** | Balises suggérées par l'IA en attente d'approbation |

Chaque catégorie affiche un badge avec le nombre d'éléments en attente. Cliquez pour naviguer vers le sous-onglet correspondant dans le [Centre de révision](#doc/synthesis%2Freview).

## Sujets tendance

La section inférieure de la page affiche une liste de cartes des sujets tendance, triés par nombre d'articles associés. Chaque carte contient :

- **Nom du sujet** — Cliquez pour entrer dans la page de détail du sujet
- **Nombre d'articles** — Nombre d'articles couverts par le sujet
- **Aperçu du résumé** — Extrait de la description du sujet
- **Boutons d'action** — Ouvrir le sujet, mettre à jour le sujet

Lorsqu'il y a plusieurs sujets actifs, utilisez le lien « Voir tout » pour parcourir la liste complète dans la page Sujets.

## Prochaines étapes

- [Synchronisation WebDAV](#doc/synthesis%2Fwebdav-sync) — Configurer la synchronisation multi-appareils des données Synthesis
- [Recherche vectorielle](#doc/synthesis%2Findex-and-citation#vector-search) — Configurer les embeddings, créer l'index et rechercher dans les articles et les Topics
- [Centre de révision](#doc/synthesis%2Freview) — Traiter les éléments de révision des correspondances de citations, des concepts et du graphe de sujets
- [Index et graphe de citations](#doc/synthesis%2Findex-and-citation) — Gérer l'index de référence canonique
