# Interactive Literature Explainer

## Objectif

Posez vos questions sur l’article et demandez une note d’étude sur les points que vous souhaitez revoir.

:::tip Consulter les sources
Les réponses sont confrontées aux sources. Consultez les passages cités et les incertitudes signalées avant de reprendre une affirmation.
:::

## Cas d'Usage

- Rencontrer des concepts ou une terminologie que vous ne comprenez pas en lisant un article
- Vouloir approfondir une partie spécifique de l'article (méthodes, expériences, démonstrations)
- Travailler avec l'IA pour retracer le raisonnement et les contributions de l'article

## Contraintes d'Entrée

| Type de Contrainte | Description |
|---------|------|
| Unité d'Entrée | Pièce jointe |
| Types Acceptés | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| Limite par parent | Au maximum 1 pièce jointe |

### Méthodes de Déclenchement

- Sélectionner directement une pièce jointe PDF ou Markdown
- La sélection de la notice parente prime sur les pièces jointes sélectionnées avec elle. Pour cette notice, les fichiers sont classés du plus ancien au plus récent selon `createdAt`, puis par nom en cas d’égalité. Le workflow prend le Markdown dont le nom sans extension correspond au premier PDF, à défaut le premier Markdown disponible, puis le premier PDF s’il n’y a aucun Markdown.

## Flux d'Exécution

```
1. Construire la Requête
   └── Téléverser la source vers le backend choisi
       └── Invoquer skill_id: "literature-explainer"

2. Traitement par le backend
   └── Lancer le mode interactif
       └── Ouvrir le panneau de chat du Tableau de Bord

3. Interaction Utilisateur
   └── Converser avec l'IA dans le Tableau de Bord des Tâches
       └── Envoyer des messages, voir les réponses

4. Fin de la Conversation
   └── Indiquez à l’agent quand vous souhaitez terminer.
```

### Flux d'Interaction

1. Après le démarrage du workflow, le Tableau de Bord des Tâches ouvre automatiquement le panneau de chat
2. Saisissez des questions ou des instructions dans la zone de chat
3. Les réponses de l'IA s'affichent en temps réel dans le panneau
4. Demandez une note d’étude si vous souhaitez en conserver une.
5. Indiquez à l’agent quand vous souhaitez terminer.

## Durée Estimée

Dépend du nombre de tours de conversation. Le chargement de la littérature et l'initialisation prennent environ 1-2 minutes, après quoi la conversation se déroule en temps réel.

## Recommandation de Modèle

🟡 Des modèles avec une **capacité de recherche web** sont recommandés. Literature Explainer dispose d'un mécanisme intégré de vérification des preuves — si le modèle peut rechercher sur le web pour vérifier les citations et les faits de l'article, la qualité de la vérification s'améliore significativement. Lorsque l'accès au web n'est pas disponible, la fonctionnalité de vérification est fortement limitée, mais le raisonnement et les questions-réponses basés sur le contenu littéraire restent possibles.

## Sorties

Si le workflow renvoie une note d’étude, Zotero l’ajoute comme nouvelle note sous la notice parente.

- Type : `data-zs-note-kind="conversation"`
- Contenu : Historique des questions-réponses (format HTML), qui peut être conservé comme notes d'étude

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Note d&#39;Étude de Literature Explainer" title="Note d&#39;Étude de Literature Explainer" loading="lazy" /><figcaption>Note d&#39;Étude de Literature Explainer</figcaption></figure>

## Paramètres

| Paramètre | Type | Description | Défaut |
|------|------|------|--------|
| `language` | string | Langue de conversation | `zh-CN` |

Valeurs disponibles : `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. Une saisie personnalisée est également prise en charge.

## Dépendances

- Dans les paramètres d’exécution, choisissez le backend Skill-Runner ou ACP, le modèle et le mode avant de lancer le workflow.
- Le backend choisi doit disposer de la compétence `literature-explainer`

## Workflows Associés

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — Générer automatiquement des résumés littéraires (recommandé d'exécuter en premier)
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — Générer une vue structurée de lecture approfondie
