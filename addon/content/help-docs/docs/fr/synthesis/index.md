# Vue d'ensemble du Synthesis Workbench

Le Synthesis Workbench est une plateforme d'analyse approfondie de la littérature fournie par Zotero Agents. Il transforme votre bibliothèque en un réseau de connaissances structuré, prenant en charge la synthèse de sujets, l'analyse de citations, la gestion de concepts et la gestion de vocabulaires contrôlés.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench Home" title="Synthesis Workbench Home" loading="lazy" /><figcaption>Synthesis Workbench Home</figcaption></figure>

## Comment l'ouvrir

1. Ouvrez le Dashboard / Espace de travail Synthesis via le **bouton de la barre d'outils** ou le **menu**
2. Basculez vers la vue **Synthesis** dans l'onglet Espace de travail

## Toutes les surfaces (pages)

Le Synthesis Workbench comporte huit surfaces de navigation :

| Surface | Fonction | Docs |
|---------|----------|------|
| **Home** | Tableau de bord de la bibliothèque : indicateurs de la bibliothèque, état de la synchronisation WebDAV et cartes des sujets tendance | [Détails](#doc/synthesis%2Fhome) |
| **Topics** | Liste et gestion des sujets : 3 modes d'affichage (graphe / grille / liste), création et mise à jour des sujets, recherche et tri des sujets | [Détails](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | Gestion de la base de connaissances conceptuelle : structure en quatre couches concepts / sens / alias / relations, superposable au graphe de sujets et au lecteur | [Détails](#doc/synthesis%2Fconcepts) |
| **Graph** | Visualisation du graphe de citations (force-directed / radial / composantes — 3 dispositions), avec filtrage par sujet et interaction nœud/arête | [Détails](#doc/synthesis%2Findex-and-citation) |
| **Index** | Index de référence canonique : vue du registre des articles (liste des articles + lignes de citation + état de liaison), vue de référence canonique (recherche / fusion / redirection / dédoublonnage) | [Détails](#doc/synthesis%2Findex-and-citation) |
| **Recherche vectorielle** | Recherche sémantique : rechercher des articles et des sections de sujets, examiner le contenu de l'index publié et entretenir l'index | [Détails](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | Gestion du vocabulaire contrôlé de balises + approbation des suggestions de tag automatique | [Détails](#doc/synthesis%2Ftags) |
| **Review** | Centre de révision : propositions de correspondances de citations, de concepts et de relations du graphe de sujets | [Détails](#doc/synthesis%2Freview) |

Le Reader est la surface de détail d'un sujet, ouverte depuis Topics. Elle contient les sections Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References et Report.

## Concepts fondamentaux

### État persistant

La bibliothèque Zotero reste la source de référence pour les notices, métadonnées, balises, collections, notes, pièces jointes et relations natives. Synthesis conserve ses index dérivés et l'état de révision dans une base SQLite auxiliaire, ainsi que le contenu appliqué de chaque sujet dans des répertoires versionnés.

**Racine de persistance :** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # Base SQLite active de Synthesis
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # Source de référence du sujet appliqué
│       ├── sidecar/**                        # Fichiers hérités, de migration, de synchronisation ou de diagnostic
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` contient les lignes auxiliaires des artefacts Synthesis, les références canoniques et leurs liaisons, les caches du graphe, les décisions de révision et les autres états d'exécution dérivés. Un arbre `data/synthesis/topics/<topicPathId>/current` valide est l'unique autorité d'exécution pour le contenu appliqué de ce sujet. Si un arbre `current` est invalide, seul ce sujet devient indisponible ; les autres sujets continuent indépendamment.

Les fichiers de `data/synthesis/sidecar/` servent aux migrations héritées, aux exports explicites, à la préparation de la synchronisation ou au diagnostic. Ils ne constituent pas le stockage normal de lecture et d'écriture du Workbench. WebDAV échange des actifs durables et ne réplique pas la base SQLite active.

Pour une sauvegarde locale complète, quittez Zotero puis copiez son répertoire de données avec le dossier `zotero-agents`, sa base et les fichiers des sujets. Sauvegardez séparément les pièces jointes liées qui se trouvent en dehors de ce répertoire.

### Reference Sidecar

Un Reference Sidecar est un index des artefacts attachés pour chaque article. Lorsqu'un workflow traite une notice littéraire et génère un résumé, une liste de références et une analyse de citations, ces artefacts sont attachés à la notice sous forme de notes structurées (Zotero Notes). Le système Sidecar analyse ces notes et enregistre l'état des artefacts (complet / partiel / manquant) dans l'index.

**Cycle de balayage du Sidecar :** Le sidecar est déclenché dans les cas suivants :

- Après l'exécution d'un workflow et l'écriture des artefacts
- Lorsqu'une opération explicite de rafraîchissement du sidecar est déclenchée
- Lorsque le système détecte des données sidecar obsolètes au démarrage

**Types d'artefacts :**

| Artefact | Description |
|----------|-------------|
| `digest` | Résumé d'article (Markdown) |
| `references` | Liste de références (JSON) |
| `citation_analysis` | Rapport d'analyse de citations (JSON) |

Les données du sidecar servent d'entrée principale à l'index de référence canonique — le système extrait les enregistrements de citations de l'artefact des références, établit les références canoniques, puis tente de les faire correspondre et de les lier aux notices de la bibliothèque.

### Flux de données

```text
Bibliothèque Zotero
    │
    ├──→ Exécution du workflow (Analyse littéraire / Lecture approfondie)
    │         │
    │         ↓
    │   Notes d'artefacts (Résumé / Références / Analyse de citations)
    │         │
    │         ↓
    │   Analyse du Reference Sidecar
    │         │
    │   state/synthesis.db
    │         ├──→ Index de référence canonique et liaisons
    │         ├──→ Projections du graphe de citations et état de révision
    │         └──→ Projections des concepts, du graphe de sujets et des balises
    │
    ├──→ Application des sujets
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics et Reader
    │
    ├──→ Index Vector Search (dérivé des sources d'articles et de sujets sélectionnées)
    │
    └──→ Échange durable WebDAV ←→ collection WebDAV distante
```

## Prérequis

Ouvrez le Workbench pour consulter la bibliothèque. Pour lancer un workflow de synthèse, installez le [paquet officiel](#doc/installation) et sélectionnez un backend compatible dans les paramètres du workflow. La recherche vectorielle utilise une connexion d’embeddings et un index dédiés.

## Prochaines étapes

- [Tableau de bord Home](#doc/synthesis%2Fhome) — Voir l'aperçu de la bibliothèque, l'état de la synchronisation et la recherche sémantique
- [Recherche vectorielle](#doc/synthesis%2Findex-and-citation#vector-search) — Configurer le service d'embeddings, créer l'index et lancer une recherche sémantique
- [Préférences](#doc/preferences#vector-retrieval) — Configurer les connexions de recherche vectorielle et les sources de l'index
- [Gestion des balises](#doc/synthesis%2Ftags) — Gérer le vocabulaire contrôlé de balises
- [Index et graphe de citations](#doc/synthesis%2Findex-and-citation) — Découvrir l'indexation des références et les réseaux de citations
- [Créer une synthèse de sujet](#doc/synthesis%2Ftopic-synthesis) — Créer des analyses de sujets
- [Centre de révision](#doc/synthesis%2Freview) — Réviser les correspondances de citations, les concepts et les propositions du graphe de sujets
- [Base de connaissances conceptuelle](#doc/synthesis%2Fconcepts) — Gérer les concepts fondamentaux
- [Synchronisation WebDAV](#doc/synthesis%2Fwebdav-sync) — Configurer la synchronisation durable
