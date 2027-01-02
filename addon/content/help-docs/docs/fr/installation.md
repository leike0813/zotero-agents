# Guide d'installation

## Configuration requise

- **Zotero** : 7.0 à 10.x
- **Plateforme** : Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **À propos des versions de Zotero** : ce plugin prend en charge Zotero 7, 9 et 10. Sous Windows et Linux, les versions représentatives 7.0.32, 9.0.6 et 10.0.1 sont testées. Pour Zotero 10 sous macOS, les preuves actuelles se limitent à un test smoke formel non bloquant du XPI ; cela ne couvre pas toutes les anciennes versions correctives.
>
> Le manifeste de développement accepte Zotero 11. Les essais sur 11.0.1 restent à faire. L’extension publiée et les workflows officiels nécessitent encore Zotero 10 ou une version antérieure.

## Installation du plugin

### Depuis GitHub/Gitee Release (recommandé)

1. Visitez [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) ou [Gitee Releases Mirror](https://gitee.com/leike0813/zotero-agents/releases)
2. Téléchargez le dernier fichier `.xpi`
3. Dans Zotero, ouvrez **Outils → Modules complémentaires**
4. Cliquez sur l'icône d'engrenage et sélectionlez **Installer un module complémentaire depuis un fichier…**
5. Sélectionnez le fichier `.xpi` téléchargé

### Via le Zotero Plugin Marketplace

Si vous avez installé le plugin [Zotero Plugin Marketplace](https://github.com/syt2/zotero-addons), vous pouvez rechercher et installer Zotero Agents directement depuis le marketplace :

1. Cliquez sur l'icône <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> dans la barre d'outils de Zotero pour ouvrir le marketplace
2. Recherchez **Zotero Agents**
3. Cliquez sur installer

### Compilation depuis les sources

La compilation nécessite Node.js 24 ou ultérieur. Suivez les [instructions de préparation](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md) de votre révision pour vérifier les composants natifs et le contenu des workflows avant de produire le XPI.

## Installation des packages de workflows officiels

Le plugin est livré **sans aucune logique métier intégrée**. Tous les workflows sont fournis via des packages de workflows officiels séparés.

### Méthode 1 : Installation par le menu (recommandé)

1. Après avoir redémarré Zotero, faites un clic droit sur n'importe quelle notice → **Zotero Agents** → **📦 Installer les packages de workflows officiels**
2. Le plugin télécharge automatiquement les derniers packages officiels depuis GitHub / Gitee
3. Une notification de succès apparaît une fois l'opération terminée ; tous les workflows officiels seront alors visibles dans le tableau de bord

### Méthode 2 : Installation depuis les Préférences

1. Ouvrez **Zotero → Paramètres → Zotero Agents**
2. Dans **Package Workflow officiel**, choisissez le canal puis cliquez sur **Rechercher des mises à jour**.
3. Vérifiez le paquet proposé et choisissez **Installer** ou **Mettre à jour**.

### Mécanisme de mise à jour

- Le plugin vérifie automatiquement les nouvelles versions des packages officiels au démarrage
- Une boîte de dialogue de confirmation apparaît lorsqu'une nouvelle version est disponible
- La liste des workflows est automatiquement rechargée après la mise à jour

Dépôt des packages de workflows officiels : [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Miroir Gitee](https://gitee.com/leike0813/zotero-agents-workflows)

Le plugin et le paquet officiel de workflows ont chacun leur numéro de version. Pour une version publiée, choisissez `stable`. Les canaux `beta` et `dev` servent à tester les versions correspondantes. Les préférences de Zotero Agents indiquent la version et le canal du paquet installé. Si une mise à jour est signalée comme incompatible, vérifiez les versions de Zotero et du plugin demandées dans le message, puis relancez la recherche. Après la mise à jour, le [tableau de bord](#doc/dashboard) permet d’examiner les anciens résultats d’analyse détectés dans votre bibliothèque personnelle.

## Vérification de l'installation

1. Redémarrez Zotero
2. Vous devriez voir l'icône **Zotero Agents** dans la barre d'outils de Zotero
3. Faites un clic droit sur n'importe quelle notice — le sous-menu **Zotero Agents** devrait apparaître (avec les workflows disponibles)

Si le menu contextuel n'affiche qu'une option **📦 Installer les packages de workflows officiels**, les packages officiels n'ont pas encore été installés — suivez les instructions ci-dessus pour les installer. Après une installation réussie, rendez-vous sur [Premiers pas](#doc/getting-started) pour configurer un backend et exécuter votre premier workflow.
