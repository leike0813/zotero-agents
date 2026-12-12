# Workflow概要

## Workflowとは

WorkflowはZotero Agentsの中核機能であり、複数のスキルステップを自動化された処理パイプラインに組み合わせることができます。Workflowは完全なタスクを定義します。入力の受信、データの処理、そして出力の生成までを涵盖します。

## Workflowの構造

```
workflow.json (マニフェストファイル)
├── manifest: メタデータ、バージョン、名前を宣言
├── parameters: 設定可能なパラメータを定義
├── inputs: 入力タイプを定義（添付ファイル、アイテム、ノートなど）
├── hooks: JavaScriptフックスクリプト（入力のフィルタリング、リクエストの構築、結果の適用）
└── provider: 必要なバックエンドタイプを指定
```

### 入力ユニットタイプ

| タイプ | 説明 |
|------|------|
| `attachment` | アイテムの添付ファイル |
| `parent` | 選択されたアイテムの親アイテム |
| `child` | 子アイテム |
| `selection` | 直接選択されたアイテム |
| `note` | ノートアイテム |
| `generated-note` | Workflowによって生成されたノート |
| `digest-image-target` | ダイジェスト代表画像のターゲット |
| `workflow` | バッチスコープ（選択不要） |

### フックシステム

Workflowは実行のさまざまな段階でカスタムJavaScriptスクリプトを実行できます。

- **validateSelection**: JavaScriptフックの実行前に入力を宣言的にフィルタリングおよび検証します
- **preflight**: 解決された入力ユニットを検査し、実行コンテキストを添付し、スキップ、`applyResult`への短絡、または1つの入力を複数のリクエストユニットに展開します
- **buildRequest**: バックエンドに送信するリクエストコンテンツを構築
- **normalizeSettings**: ユーザー設定を正規化
- **applyResult**: バックエンドから返された結果をZoteroに適用

## 4つの実行バックエンド

Workflowは4つのバックエンドタイプを通じて実行できます。

| バックエンド | リクエストタイプ | 用途 |
|---------|-------------|---------|
| **Skill-Runner** | `skillrunner.job.v1` / `skillrunner.sequence.v1` | 一般的なスキル実行、インタラクティブモードに対応 |
| **ACP** | `acp.prompt.v1` / `acp.skill.run.v1` / `skillrunner.sequence.v1` | ACPバックエンド経由の会話またはスキル実行 |
| **Generic HTTP** | `generic-http.request.v1` / `generic-http.steps.v1` | HTTP API呼び出し |
| **Pass-through** | `pass-through.run.v1` | 純粋なローカル操作、リモートバックエンド不要 |

実行設定で Skill-Runner または ACP バックエンドを選び、モデルとモードを確認してから開始してください。

## 公式Workflowパッケージ

公式Workflowは**スタンドアロンパッケージ**として公開・インストールされ、プラグイン本体とは切り離されています。インストール方法:

- 右クリックメニュー → **Zotero Agents** → **📦 Install Official Workflow Package**
- 環境設定で**Install Official Workflow Package**をクリック

公式パッケージは3つのアップデートチャネルに対応しています: stable / beta / dev。プラグインは起動時に自動的にアップデートをチェックします。

## 公式Workflow

プラグインには機能別にグループ化された一連の公式Workflowが含まれています:

### 📚 文献分析ツールキット

| Workflow | 目的 | 入力 | バックエンド | ドキュメント |
|---------|------|------|------|------|
| **Literature Analysis** ⭐ | PDF または Markdown から要約、参考文献リスト、引用分析、論文評価を生成します。 続けてタグの正規化も実行できます。 | 添付ファイル | Skill-Runner / ACP | [詳細](#doc/workflows%2Fliterature-analysis) |
| **Literature Metadata Curator** | Zotero アイテムの書誌メタデータをクエリ、修正、補完 | 親アイテム | Skill-Runner | [詳細](#doc/workflows%2Fliterature-metadata-curator) |
| **Literature Translator** | 用語集管理と品質ゲート付きで学術文献を翻訳 | 添付ファイル | Skill-Runner | [詳細](#doc/workflows%2Fliterature-translator) |
| **Interactive Literature Explainer** | 論文について対話し、引用箇所と不確実な点を確認できます。 | 添付ファイル | Skill-Runner / ACP | [詳細](#doc/workflows%2Fliterature-explainer) |
| **Deep Reading** | 翻訳サポート付きの構造化された深読HTMLビューを生成 | 添付ファイル | ACP | [詳細](#doc/workflows%2Fliterature-deep-reading) |
| **Literature Search & Ingest** | エージェントに学術文献を検索させ、Zoteroに直接取り込む | workflow | ACP | [詳細](#doc/workflows%2Fliterature-search-ingest) |
| **Collection Collector** | 宣言されたスコープに基づき既存コレクション用にライブラリから既存文献を選択 | workflow | ACP | [詳細](#doc/workflows%2Fcollection-collector) |
| **Export/Import Literature Bundle** | メタデータ、添付ファイル、ノート付き Zotero アイテムのポータブル ZIP バンドルをエクスポート/インポート | 親アイテム / workflow | Pass-through | [詳細](#doc/workflows%2Fexport-import-literature-bundle) |
| **Export Research Bundle** | ライブラリと Synthesis コンテキストから論文プロジェクトの読み取り専用リサーチバンドルを自動構成 | workflow | Skill-Runner | [詳細](#doc/workflows%2Fexport-research-bundle) |
| **Tag Auditor** | ライブラリの全アイテムを統制タグ語彙に対してスキャンし適合性を報告 | workflow | Pass-through | [詳細](#doc/workflows%2Ftag-auditor) |
| **Tag Bootstrapper** | 研究ドメインの統制されたタグ語彙を対話的に作成 | workflow | Skill-Runner | [詳細](#doc/workflows%2Ftag-bootstrapper) |
| **Tag Regulator** | 統制語彙に基づいてタグを正規化し、新しいタグを推論 | 親アイテム | Skill-Runner | [詳細](#doc/workflows%2Ftag-regulator) |
| **Export/Import Notes** | 分析ノートのエクスポート・インポート、編集と再インポートに対応 | 親アイテム | Pass-through | [詳細](#doc/workflows%2Fexport-import-notes) |
| **Add Digest Representative Image** | 文献ダイジェストに代表画像を追加 | 親アイテム | ACP | — |

### 🛠️ ユーティリティ

| Workflow | 目的 | 入力 | バックエンド | ドキュメント |
|---------|------|------|------|------|
| **MinerU PDF Parsing** | MinerUサービスを呼び出してPDFをMarkdownに解析 | 添付ファイル | Generic HTTP | [詳細](#doc/workflows%2Fmineru) |
| **Topic Synthesis** | トピック統合分析とレポートを作成する3ステップのパイプライン | workflow | ACP | [詳細](#doc/workflows%2Ftopic-synthesis) |
| **Manuscript Literature Framing** | Introduction / Related WorkのLaTeXドラフトを生成 | workflow | ACP | [詳細](#doc/workflows%2Fmanuscript-literature-framing) |

### 🔧 デバッグツール

| Workflow | 目的 | バックエンド | ドキュメント |
|---------|------|------|------|
| **Debug Probe** | Workflowシステムの開発テストと診断 | Skill-Runner | [詳細](#doc/workflows%2Fdebug-probe) |

## 次のステップ

- [Workflowの実行と設定](#doc/workflows%2Finvocation)
- [バックエンドの設定](#doc/backends%2Findex) — バックエンド設定の詳細手順
