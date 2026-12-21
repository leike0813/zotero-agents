# Index et graphe de citations

## Surface Index

Dans la page Synthesis Workbench → Index, vous pouvez gérer l'index de référence canonique. La surface Index contient **deux sous-vues** :

### Vue Registre

Affiche une liste de tous les articles suivis dans la bibliothèque, chaque ligne montrant un article et son état de couverture :

- **Informations sur l'article** : Titre, auteur, année
- **Couverture** : Complet / Partiel / Manquant (état de couverture des trois types d'artefacts : résumé, références, analyse de citations)
- **Ligne extensible** : Lorsqu'elle est déployée, affiche la liste des références de l'article, chaque citation étant marquée par son état de liaison (unbound / candidate / accepted / rejected)
- **Filtre** : Filtrer par portée (all / library / cited), couverture ou recherche

La recherche et les filtres s'appliquent à la bibliothèque et à la portée sélectionnées. Chaque page affiche jusqu'à 100 articles correspondants ; les références déployées ne consomment pas d'emplacement de page. Utilisez les commandes fléchées en bas ou saisissez un numéro de page pour naviguer. Le total est compté en arrière-plan ; la commande de dernière page et le saut par numéro deviennent disponibles une fois le comptage terminé. Un indicateur animé en fin de tableau signale que la page courante est encore en cours de chargement.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index.webp" alt="Synthesis Index Registry View" title="Synthesis Index Registry View" loading="lazy" /><figcaption>Synthesis Index Registry View</figcaption></figure>

### Vue Référence canonique

Affichée lorsque l'outil d'indexation actif est basculé sur « Réviser le canon » :

- **Liste des références canoniques** : Enregistrements de références canoniques dédoublonnés
- **Recherche et filtre** : Filtrer par état de liaison, visibilité dans le graphe, état de redirection, ou s'il existe des candidats en double
- **Actions** : Modification des métadonnées, fusion des références en double, création de redirections, consultation des éléments de révision

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index_canonical-revision.webp" alt="Synthesis Index Canonical Reference Revision View" title="Synthesis Index Canonical Reference Revision View" loading="lazy" /><figcaption>Synthesis Index Canonical Reference Revision View</figcaption></figure>

## Index de référence canonique

L'index de référence canonique est l'index central du système Synthesis, effectuant le dédoublonnage et la canonisation de toutes les références des articles de la bibliothèque. Il obtient les données brutes de citations depuis le Reference Sidecar (voir la section « Reference Sidecar » dans la [Vue d'ensemble](#doc/synthesis%2Findex)) et forme l'index par extraction, canonisation et liaison par correspondance.

### Fonctionnalités

- **Recherche plein texte** : Rechercher dans toutes les références canonisées
- **Modification des métadonnées** : Modifier les métadonnées des enregistrements de citations
- **Fusion** : Fusionner des enregistrements de références en double (crée automatiquement des redirections)
- **Redirection** : Pointer une référence vers un autre enregistrement canonique
- **Révision** : Voir les éléments de révision de qualité pour la correspondance de citations
- **Dédoublonnage** : Découvrir des références potentiellement en double

### Types d'enregistrements de référence

| Type | Description |
|------|-------------|
| **Bound** | Associé à une notice de la bibliothèque Zotero |
| **External** | Littérature connue ne figurant pas dans la bibliothèque Zotero actuelle |
| **Unresolved** | Extrait des références mais pas encore identifié |

## Pipeline de correspondance des références

La correspondance des références est le processus d'établissement automatique d'associations entre les références extraites des articles et les notices de la bibliothèque Zotero. Le système utilise un **modèle en deux étapes** pour équilibrer performance et précision.

### Modèle en deux étapes

#### Étape 1 : Rafraîchissement léger du Sidecar

S'exécute pendant les opérations régulières (ex. : après l'application d'un résumé), analyse l'état du sidecar, compare les hashs d'artefacts de citation et ne traite que les références ayant changé. **N'exécute pas de dédoublonnage avancé ni de construction d'index**, effectue uniquement une assignation canonique et une liaison légères.

- Déclencheur : Après l'exécution du workflow et l'écriture des artefacts, ou via une opération de rafraîchissement explicite
- Portée : Incrémentale (uniquement les références modifiées)
- La recherche utilise la `citeKey` ou une correspondance exacte sur le titre normalisé et l’année.

#### Étape 2 : Correspondance de citations avancée

Une opération de correspondance profonde déclenchée explicitement. Construit un index complet de correspondance de citations et exécute des algorithmes complets de correspondance et de dédoublonnage.

- Lancez la recherche avancée de correspondances dans le Workbench et confirmez son exécution.
- Portée : Complète
- Algorithme : Correspondance multi-stratégies + dédoublonnage par clustering

:::caution Note sur les performances
La correspondance de citations avancée, le rafraîchissement de l'index et la reconstruction du graphe de citations sont des opérations intensives en calcul. Puisque Zotero utilise une architecture de processus hôte unique, ces opérations peuvent provoquer de brefs ralentissements de l'interface utilisateur pendant l'exécution. Veuillez faire preuve de patience. Ce problème devrait être résolu lors d'une future refonte architecturale.
:::

### Stratégies de correspondance

| Stratégie | Base de correspondance | Confiance | Description |
|----------|-------------|------------|-------------|
| Correspondance DOI | Identifiant DOI | Déterministe | Correspondance exacte, acceptée automatiquement |
| Correspondance arXiv | ID arXiv | Déterministe | Correspondance exacte, acceptée automatiquement |
| Similarité de titre | Correspondance floue de titres | Haute / Moyenne / Basse | Utilise les titres normalisés et les titres compacts pour le calcul de similarité |
| Auteur + Année | Noms d'auteurs et année de publication | Moyenne / Basse | Combine la normalisation des auteurs et la plage d'années pour la correspondance |

La correspondance avancée des références peut aussi s'appuyer sur les DOI, les identifiants dérivés d'arXiv et d'URL, la `citeKey`, le titre compact, les indices titre/auteur/année et des comparaisons floues contrôlées. Les faits déterminants ou à haute confiance peuvent être enregistrés automatiquement. Les résultats faibles, suggérés ou ambigus deviennent des propositions de révision. Le dédoublonnage flou des références externes sert uniquement à la révision et ne peut pas créer automatiquement des redirections.

La liaison légère du Sidecar reste plus restrictive. Elle lie une `citeKey` normalisée exacte et unique, ou résout un enregistrement unique à partir de la table exacte `normalized_title` plus année. Elle n'effectue pas de correspondance DOI, arXiv ou ISBN et ne lance pas le pipeline avancé de dédoublonnage.

### Niveaux de confiance

| Niveau | Description | Action recommandée |
|-------|-------------|-------------------|
| `deterministic` | Correspondance déterministe | Acceptation automatique |
| `high` | Haute confiance | Acceptable |
| `medium` | Confiance moyenne | Révision recommandée |
| `low` | Confiance faible | Révision requise |
| `review` | Nécessite un jugement humain | Révision obligatoire |

### Dédoublonnage par clustering

L'étape de correspondance avancée effectue un dédoublonnage par clustering sur les références canoniques. Processus de l'algorithme :

1. Construction d'un enregistrement de dédoublonnage pour chaque référence canonique (incluant le filtrage d'éligibilité et l'analyse du bruit bibliographique)
2. La comparaison par paires produit des arêtes de cluster (correspondance exacte d'identifiants, correspondance canonique de titres, correspondance floue de titres, etc.)
3. Les arêtes sont agrégées en clusters et sous-clusters
4. Enregistre les faits déterministes ou à haute confiance et crée des propositions de révision pour les cas faibles, suggérés ou ambigus

Les correspondances à faible confiance (par exemple `contained_extension_risk`) ne déclenchent jamais de redirections automatiques et nécessitent une révision par l'utilisateur. Le dédoublonnage flou entre références externes reste réservé à la révision.

### Surface de révision

Dans le [Centre de révision](#doc/synthesis%2Freview), vous pouvez voir et traiter les propositions de correspondance de citations, en les acceptant ou en les rejetant une par une.

## Recherche vectorielle {#vector-search}

**Recherche vectorielle** est l'onglet du Synthesis Workbench consacré à la recherche sémantique. Dans les préférences, la section de configuration correspondante s'appelle **Vector Retrieval** ; sur Home, sa carte de service s'appelle **Recherche sémantique**. Ces trois vues utilisent la même configuration d'embeddings gérée par le Host et le même état de l'index publié.

### Configurer et tester les embeddings

1. Ouvrez **Zotero → Settings → Zotero Agents → Vector Retrieval** ([Préférences](#doc/preferences#vector-retrieval)). Cochez **Enable vector retrieval**.
2. Ajoutez une connexion ou sélectionnez-en une. Donnez-lui un nom qui identifie le point d'accès et le modèle.
3. Choisissez le protocole : compatible OpenAI, Ollama, TEI, Cohere, Voyage ou Gemini.
4. Saisissez l'URL du service et l'identifiant exact du modèle. **Découvrir les modèles** peut lister les modèles annoncés par le service, mais cette découverte ne détermine pas les dimensions des embeddings.
5. Configurez l'authentification sans identifiant, avec un jeton Bearer ou avec un seul en-tête personnalisé. Les identifiants sont stockés séparément et chiffrés.
6. Dans **Advanced options**, définissez des dimensions uniquement si le service exige une taille de sortie explicite. Configurez les préfixes facultatifs de requête et de document, ainsi que les paramètres JSON `common`, `query` et `document`, lorsque le modèle les attend.
7. Sous **Connexions principale et de secours**, sélectionnez la connexion principale et ajoutez les connexions de secours dans l'ordre souhaité.
8. Sélectionnez les sources de l'index : **Item metadata**, **Attachment full text**, **Analysis content** et **Include topic sections** selon vos besoins. Pour indexer uniquement les sujets, décochez les trois sources d'articles.
9. Choisissez **Save** pour conserver le brouillon sans accès réseau ni travail d'indexation, ou **Enregistrer et tester** pour exécuter la sonde synthétique fixe requête/document.

Un test réussi enregistre le point d'accès, l'authentification, le modèle, les dimensions réelles, les préfixes et les options d'encodage effectives. Un test échoué laisse la configuration enregistrée mais non vérifiée. Modifier le point d'accès ou l'identifiant invalide le test précédent. Modifier les options d'encodage change l'identité de l'index et impose une reconstruction explicite.

### Créer, publier et entretenir l'index

1. Ouvrez **Recherche vectorielle** depuis l'onglet du Workbench ou depuis la carte **Recherche sémantique** de Home.
2. Dépliez **Détails et maintenance de l’index**. Comparez la portée publiée aux paramètres en attente avant de choisir une opération.
3. Si aucun index utilisable n'est publié, choisissez **Créer l'index**.
4. Si les identités et portées active et en attente sont compatibles avec l'index publié, choisissez **Mettre à jour l'index** pour le travail incrémental.
5. Si l'identité ou la portée diffère, ou si une option d'encodage effective a changé, choisissez **Reconstruire l'index**.
6. Pendant une opération, utilisez **Annuler** lorsqu'elle doit s'arrêter. Si une tâche demande à être reprise, utilisez **Continuer**. Pour une tâche échouée ou annulée, utilisez **Réessayer**.
7. **Nettoyer / réessayer les candidats** répare séparément l'état des candidats, sans toucher à la publication.

Les créations et reconstructions publient groupe de sources par groupe de sources. Les groupes compacts de métadonnées et de texte intégral sont publiés atomiquement avec leurs propres contrôles d'intégrité ; les groupes de sujets et d'analyse utilisent la même frontière par groupe de sources. Pour un vaste index, la publication par groupes peut se prolonger longtemps après que les premiers groupes sont devenus utilisables. Le nettoyage s'exécute comme une queue indépendante après la publication. Un échec du dernier entretien ou du nettoyage n'invalide pas à lui seul une publication antérieure utilisable. La fin de l'opération, les lacunes de couverture, les échecs et un problème séparé de la queue sont signalés indépendamment.

### Interroger l'index

1. Dans **Recherche vectorielle → Recherche sémantique**, saisissez une question ou une expression.
2. Choisissez **Publications** ou **Thèmes** comme cible.
3. Définissez éventuellement **Similarité cosinus minimale** pour écarter les résultats faibles.
4. Ouvrez un résultat dans Zotero, ou ouvrez la section correspondante du sujet dans le Reader.

Le budget de la requête au premier plan est de cinq minutes, y compris l'admission dans la file d'embeddings partagée. Dans cette limite, l'encodage de la requête dispose de 90 secondes, le calcul de similarité exact de 30 secondes et la vérification des sources de 30 secondes. Une phase expirée conserve les résultats vérifiés et signale une couverture réduite. **Contenu de l’index** filtre par bibliothèque, type de source et état avant la pagination. Le déploiement d'une ligne n'affiche des plages de fragments navigables que pour les sources dont le contenu actuel est encore vérifié par rapport à l'index publié.

## Graphe de citations

Le graphe de citations visualise les articles de la bibliothèque et leurs références sous forme de graphe réseau. Les données du graphe sont construites comme une projection SQLite et peuvent tolérer un certain degré d'obsolescence des données (n'est pas un miroir en temps réel).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/citation-graph.webp" alt="Synthesis Citation Graph" title="Synthesis Citation Graph" loading="lazy" /><figcaption>Synthesis Citation Graph</figcaption></figure>

### Types de nœuds

| Nœud | Couleur | Description |
|------|-------|-------------|
| `library_paper` | Bleu | Articles déjà dans la bibliothèque Zotero |
| `external_reference` | Vert | Références connues ne figurant pas dans la bibliothèque |
| `unresolved_reference` | Gris | Références extraites mais non identifiées |

### Informations sur les arêtes

Chaque arête de citation contient :

- **mention_count** : Nombre de fois citée
- **primary_role** : Rôle de citation principal (ex. : contexte, comparaison, support, contraste)
- **aux_roles** : Liste des rôles auxiliaires
- **role_evidence** : Base pour la détermination du rôle

### Métriques du graphe

Le graphe de citations peut calculer diverses métriques pour aider à identifier les articles fondamentaux et les travaux influents :

| Métrique | Description |
|--------|-------------|
| **Nombre de citations** | Nombre total de fois qu'un article est cité |
| **PageRank** | Score d'importance d'un nœud basé sur la structure du graphe |
| **Foundation Score** | Degré auquel il sert de travail fondateur dans le domaine |
| **Frontier Score** | Degré auquel il représente un travail de pointe |

### Dispositions de visualisation

| Disposition | Description | Cas d'utilisation |
|--------|-------------|----------|
| **Force (Force-Directed)** | Disposition ForceAtlas2 (Rust) | Explorer la structure globale |
| **Radial** | Déploiement autour d'un nœud sélectionné | Analyser le réseau de citations d'un article |
| **Composantes** | Regroupement par composantes connexes | Découvrir des clusters de citations indépendants |

### Opérations interactives

- **Zoom / Déplacement** : Parcourir le graphe librement
- **Survol** : Voir les étiquettes des nœuds et les informations de base
- **Clic sur le nœud** : Ouvrir la notice d'article correspondante dans Zotero
- **Filtrer** : Filtrer les citations affichées par rôle, sujet ou type de nœud
- **Afficher/masquer les citations à faible signal** : Afficher/masquer les arêtes à faible nombre de citations
- **Curseur de profondeur** : Contrôler la profondeur d'expansion du réseau de citations

### Filtrage par sujet

Vous pouvez filtrer le graphe de citations par sujet pour n'afficher que les articles et les relations de citations liés à des sujets spécifiques. Les portées de sujets sont affichées dans le graphe avec différentes couleurs et groupements.

## Prochaines étapes

- [Centre de révision](#doc/synthesis%2Freview) — Réviser les propositions de correspondance et de dédoublonnage de citations
- [Créer une synthèse de sujet](#doc/synthesis%2Ftopic-synthesis) — Créer des analyses de sujets basées sur les réseaux de citations
- [Tableau de bord Home](#doc/synthesis%2Fhome) — Voir les métriques d'aperçu de la bibliothèque
- [Recherche vectorielle](#doc/synthesis%2Findex-and-citation#vector-search) — Configurer les embeddings, créer l'index et rechercher dans les articles et les Topics
- [Synchronisation WebDAV](#doc/synthesis%2Fwebdav-sync) — Synchroniser les données de liaison de citations entre appareils
