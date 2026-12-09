# 環境設定

Zotero Agentsの設定は**Zotero → 設定 → Zotero Agents**（Windows/Linux）または**Zotero → 環境設定 → Zotero Agents**（macOS）に配置されている。

## Workflow設定

### Workflowディレクトリ

- **パス**: Workflowを格納するカスタムディレクトリ
- **デフォルト場所**: `<Zotero Data>/zotero-agents/data/workflows`
- **Workflowをスキャン**: ボタンをクリックしてディレクトリを再スキャンし、すべてのWorkflowをロード

### Skillディレクトリ

- **パス**: Skillパッケージを格納するカスタムディレクトリ
- **スキャン**: ボタンをクリックしてディレクトリをスキャンし、Skillをロード

### 公式Workflowパッケージ

公式Workflowは独立したコンテンツパッケージとして配布され、プラグイン本体からは切り離されている。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Workflow設定ページ" title="Workflow設定ページ" loading="lazy" /><figcaption>Workflow設定ページ</figcaption></figure>

| 設定 | タイプ | 説明 |
|---------|------|-------------|
| **公式Workflowパッケージをインストール** | ボタン | GitHub / Giteeから最新の公式パッケージをダウンロードしてインストール |
| **更新を確認** | ボタン | リモートで新バージョンが利用可能かを確認 |
| **ステータス** | テキスト | 現在インストールされているパッケージのバージョンとチャネル情報を表示 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="公式Workflowパッケージの内容" title="公式Workflowパッケージの内容" loading="lazy" /><figcaption>公式Workflowパッケージの内容</figcaption></figure>

#### 更新チャネル

3つの更新チャネルから選択できる。

| チャネル | 説明 |
|---------|-------------|
| **stable** | 安定版リリース（推奨） |
| **beta** | ベータリリース。今後の機能を含む |
| **dev** | 開発リリース。最新の実験的変更を含む |

チャネルを切り替えた後、**更新を確認**をクリックしてそのチャネルの最新パッケージを取得する。

### 実行時設定

- **Skill実行フィードバックを有効にする**: 有効にすると、スキル実行はMarkdownフィードバックサイドカーを書き込める。これらはダッシュボードのSkillフィードバックパネルで収集される

## Host Bridge

外部のAIツールやCLIがZoteroライブラリにアクセスするための組み込みHTTPサービスである。詳細は[Host Bridge](#doc/backends%2Fhost-bridge)を参照。

| 設定 | タイプ | 説明 |
|---------|------|-------------|
| **MCPサーバーを有効にする** | ブール値 | MCPプロトコルインターフェースも公開する |
| **書き込み承認を無効にする** | ブール値 | 危険：すべての書き込み承認をバイパスする |
| **LANアクセスを有効にする** | ブール値 | LANアクセスを許可する |
| **固定ポート** | ブール値 | ランダムポートではなく固定ポートを使用する |
| **ポート番号** | 数値 | 固定ポート値（デフォルト26570） |
| **LAN IP** | 文字列 | 通知するIPを手動で指定（空欄で自動検出） |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Host Bridge設定ページ" title="Host Bridge設定ページ" loading="lazy" /><figcaption>Host Bridge設定ページ</figcaption></figure>

アクションボタン：

- **スタート/エンドポイントを表示**: サービスを開始し、エンドポイントURLを表示
- **トークンをローテーション**: セッショントークンをローテーション
- **マスタートークンを作成/ローテーション**: 永続トークンを生成
- **マスタートークンをコピー**: クリップボードにコピー
- **リモートCLIプロファイルをコピー**: リモート接続設定を取得
- **CLIをインストール**: `zotero-bridge`をワンクリックでインストール

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Host Bridge危険なアクションエリアを展開" title="Host Bridge危険なアクションエリアを展開" loading="lazy" /><figcaption>Host Bridge危険なアクションエリアを展開</figcaption></figure>

## SkillRunnerローカルバックエンド

> ⚠️ このモードは、エージェントツールのインストールに全く馴染みがなく、Dockerも使用できないユーザーにのみ適している。ACPエージェントがすでにあるか、Dockerを使用できる場合は、[ACPバックエンド](#doc/backends%2Facp)または[DockerデプロイのSkill-Runner](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment)を優先されたい。

ローカルSkill-Runnerはプラグインの開始/停止とともに起動・停止する。Zoteroを閉じるとすべてのタスクが終了する。実行時管理機能は以下の通りである。

| 機能 | 説明 |
|---------|-------------|
| **ワンクリックデプロイ** | Skill-Runnerランタイムの最新版をダウンロードしてインストール |
| **スタート** | ローカルSkill-Runnerプロセスを起動 |
| **ストップ** | 実行中のローカルSkill-Runnerを停止 |
| **アンインストール** | インストールされたランタイムファイルを削除 |
| **管理UIを開く** | プラグイン内でバックエンド管理インターフェースを開く |
| **Skillsフォルダを開く** | Skillファイルが格納されているディレクトリを開く |
| **モデルキャッシュを更新** | バックエンドのモデルリストキャッシュをアップデート |
| **デバッグコンソールを開く** | バックエンドのログ出力を表示 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="SkillRunnerローカルバックエンド設定ページ" title="SkillRunnerローカルバックエンド設定ページ" loading="lazy" /><figcaption>SkillRunnerローカルバックエンド設定ページ</figcaption></figure>

## バックエンドマネージャー

すべてのバックエンドプロファイルを管理する。

- プロバイダ別にグループ化（SkillRunner、ACP、Generic HTTP）
- バックエンドの追加・編集・削除
- 各バックエンドは以下を設定可能：ID、Base URL、Bearer Token、タイムアウト

## ベクトル検索の設定（Vector Retrieval） {#vector-retrieval}

Synthesis の埋め込み接続を設定する。ここで保存した内容はワークベンチにも反映される。

1. Zotero の設定で **Zotero Agents → Vector Retrieval** を開き、ベクトル検索を有効にする。「接続」で既存の接続を選ぶか追加し、接続先とモデルが分かる名前を付ける。
2. プロトコル（OpenAI 互換、Ollama、TEI、Cohere、Voyage、Gemini）を選び、サービス URL と正確なモデル ID を入力する。「モデルを検出」でサービスのモデル一覧を取得できるが、実際の次元数は接続テストで確認する。
3. 認証はなし、Bearer トークン、または名前を指定したカスタムヘッダー 1 件から選ぶ。認証情報は設定本体と分けて暗号化保存される。
4. **Advanced options** で、サービスが出力サイズの指定を求める場合だけ次元数を設定する。必要に応じてクエリ用・文書用のプレフィックスと `common`、`query`、`document` の JSON パラメーターを入力する。
5. 「優先接続とフォールバック」で優先接続と予備接続の順序を指定する。切り替え先として使えるのは、実際のエンコード条件が一致する接続だけ。
6. 対象にはアイテムのメタデータ、添付ファイルの全文、分析内容、トピックの節を選べる。トピックだけを索引化するには論文側の 3 項目をすべて外し、トピックの節だけを選ぶ。
7. **Save** はオフラインで設定を保存する。「保存してテスト」で保存すると、固定のテスト用クエリと文書をエンコードして接続を確認する。どちらの操作でも索引の構築は始まらない。

成功すると、接続先、認証構成、モデル、実際の次元数、プレフィックス、適用されたエンコード条件が記録される。失敗しても設定は保存され、未検証と表示される。接続先や認証情報を変更した場合は再テストが必要。プレフィックスなど実際のエンコード条件を変更した場合は、新しい条件を使う前にインデックスを明示的に再構築する。

[ベクトル検索](#doc/synthesis%2Findex-and-citation#vector-search)の「索引の詳細と管理」でインデックスを構築・更新・再構築してから、「意味検索」で検索する。「索引の内容」では収録済みの資料を確認できる。

## WebDAV同期

Synthesis Workbenchのデバイス間で永続データを同期する機能。詳細は[WebDAV同期](#doc/synthesis%2Fwebdav-sync)を参照。 競合時に使える操作はサーバーの `allowedActions` によって決まる。[競合処理](#doc/synthesis%2Fwebdav-sync#競合処理)を参照。

| 設定 | タイプ | デフォルト | 説明 |
|---------|------|---------|-------------|
| **WebDAV同期を有効にする** | ブール値 | `false` | メインスイッチ |
| **Base URL** | 文字列 | `""` | WebDAVサーバーアドレス |
| **リモートパス** | 文字列 | `"zotero-agents"` | リモートディレクトリパス |
| **ユーザー名** | 文字列 | `""` | WebDAVユーザー名 |
| **パスワード/トークン** | 暗号化 | `""` | パスワードまたはアプリトークン（AES-256-GCM暗号化） |
| **自動同期** | ブール値 | `false` | 各変更後に自動的に同期をトリガー |
| **自動リトライ** | ブール値 | `false` | 失敗時に自動的にリトライ |

アクションボタン：設定を保存、認証情報を保存、接続テスト。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="WebDAV同期設定ページ" title="WebDAV同期設定ページ" loading="lazy" /><figcaption>WebDAV同期設定ページ</figcaption></figure>

## 実行時データ

- **永続化ルート**: `<Zotero Data>/zotero-agents/`

状態ファイル、`data/`、`runtime/`、キャッシュ、ログ、一時ファイルの使用量と整合性を確認できる。`state/synthesis.db` などの状態データベースとトピックの `current` は診断専用で、この画面から削除できない。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="実行時データと永続化管理ページ" title="実行時データと永続化管理ページ" loading="lazy" /><figcaption>実行時データと永続化管理ページ</figcaption></figure>

## 一般オプション

- **デフォルトバックエンド**: 使用するデフォルトのバックエンドインスタンスを選択
- **ローカルバックエンドを自動開始**: Zotero起動時にSkill-Runnerを自動的に開始
- **ログレベル**: ログレベルを設定
- **組み込みMarkdownリーダーを有効にする**: チェックすると、`.md`添付ファイルをダブルクリックした際に組み込みリーダーで開く。チェックを外すと、システムのデフォルトオープナーが復元される（デフォルトで有効）

## 設定ナビゲーションパス

```
Zotero → 設定 → Zotero Agents
├── Workflow設定
│   ├── Workflowディレクトリ
│   ├── Skillディレクトリ
│   ├── 公式Workflowパッケージ
│   └── 実行時設定
├── Host Bridge
│   ├── サービスの開始/停止
│   ├── ネットワークとポート
│   └── トークン管理
├── SkillRunnerローカルバックエンド
├── バックエンドマネージャー
├── Vector Retrieval
├── WebDAV同期
├── 実行時データ
└── 一般オプション
```
