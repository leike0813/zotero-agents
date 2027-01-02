# インストールガイド

## システム要件

- **Zotero**: 7.0～10.x
- **プラットフォーム**: Windows 10以降、macOS 12以降、Linux（x86_64 / x86 / ARM64 / ARM）

> **Zoteroバージョンについて**: 本プラグインはZotero 7、9、10をサポートします。WindowsとLinuxでは代表バージョン7.0.32、9.0.6、10.0.1をテストしています。macOS上のZotero 10は、現時点では非ブロッキングの正式XPIスモークテストが証拠であり、過去のすべてのパッチ版を網羅するものではありません。
>
> 開発版のマニフェストは Zotero 11 を許可しています。11.0.1 での実機検証は未完了です。公開済みのプラグインと公式ワークフローには引き続き Zotero 10 以前が必要です。

## プラグインのインストール

### GitHub/Giteeリリースから（推奨）

1. [GitHub Releases](https://github.com/leike0813/zotero-agents/releases)または[Gitee Releasesミラー](https://gitee.com/leike0813/zotero-agents/releases)にアクセス
2. 最新の`.xpi`ファイルをダウンロード
3. Zoteroで**ツール → アドオン**を開く
4. 歯車アイコンをクリックし、**ファイルからアドオンをインストール...**を選択
5. ダウンロードした`.xpi`ファイルを選択

### Zotero プラグインマーケットプレイス経由

[Zotero プラグインマーケットプレイス](https://github.com/syt2/zotero-addons)プラグインをインストールしている場合、マーケットプレイスから直接 Zotero Agents を検索してインストールできます：

1. Zotero ツールバーの <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> アイコンをクリックしてマーケットプレイスを開く
2. **Zotero Agents** を検索
3. インストールをクリック

### ソースからビルド

ソースからのビルドには Node.js 24 以降が必要です。使用するリビジョンの[ビルド準備手順](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md)に従ってネイティブコンポーネントとワークフローの内容を確認してから、XPI を作成してください。

## 公式Workflowパッケージのインストール

本プラグインには**組み込みのビジネスロジックはない**。すべてのWorkflowは公式Workflowパッケージとして別途提供される。

### 方法1：メニューからのインストール（推奨）

1. Zoteroを再起動後、任意のアイテムを右クリック → **Zotero Agents** → **📦 公式Workflowパッケージをインストール**
2. プラグインがGitHub / Giteeから最新の公式パッケージを自動的にダウンロード
3. 完了すると成功の通知が表示される。ダッシュボードですべての公式Workflowが参照可能になる

### 方法2：環境設定からのインストール

1. **Zotero → 設定 → Zotero Agents**を開く
2. 「**公式 Workflow パッケージ**」でチャンネルを選び、「**更新を確認**」をクリックします。
3. 表示されたパッケージを確認し、「**インストール**」または「**更新**」を選びます。

### 更新メカニズム

- プラグインは起動時に公式パッケージの新バージョンを自動的にチェック
- 新バージョンが利用可能な場合は確認ダイアログが表示される
- 更新後にWorkflowリストが自動的にリロードされる

公式Workflowパッケージリポジトリ：[GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Giteeミラー](https://gitee.com/leike0813/zotero-agents-workflows)

プラグインと公式ワークフローパッケージは個別にバージョン管理されています。正式版では `stable` を選び、テスト時には対象の `beta` または `dev` を選びます。インストール済みのパッケージのバージョンとチャンネルは Zotero Agents の設定で確認できます。互換性の警告が出た場合は、表示された理由に沿って Zotero とプラグインの必要バージョンを確認し、更新を再度チェックしてください。更新後、個人ライブラリ内に旧形式の分析結果が見つかった場合は、[ダッシュボード](#doc/dashboard)で移行対象を確認できます。

## インストールの検証

1. Zoteroを再起動
2. Zoteroツールバーに**Zotero Agents**アイコンが表示される
3. 任意のアイテムを右クリックすると、**Zotero Agents**サブメニューが表示される（利用可能なWorkflowを含む）

右クリックメニューに**📦 公式Workflowパッケージをインストール**オプションのみが表示される場合、公式パッケージはまだインストールされていない。上記の手順に従ってインストールされたい。インストールが成功したら、[はじめに](#doc/getting-started)に進み、バックエンドを設定して最初のWorkflowを実行する。
