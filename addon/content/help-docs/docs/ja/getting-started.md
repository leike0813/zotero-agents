# はじめに

## 1. 公式Workflowパッケージのインストール

プラグイン自体にはビジネスロジックが含まれていない。プラグインのインストール後、まず公式Workflowパッケージをインストールする必要がある。

1. 任意のZoteroアイテムを右クリック → **Zotero Agents** → **📦 公式Workflowパッケージをインストール**
2. ダウンロードとインストールが完了するまで待機
3. インストールが成功すると、ダッシュボードですべての公式Workflowが参照可能になる

**Zotero → 設定 → Zotero Agents**から、いつでも公式パッケージのインストールや更新が可能である。

## 2. バックエンドの設定

### ACPバックエンド（推奨）

すでに対応するエージェントを使っている場合は ACP を選べます。バックエンドマネージャーに追加する前に、プリセットに必要なツールとログイン方法を確認してください。

1. **ツール → [バックエンドマネージャー](#doc/backends%2Fbackend-manager)**を開く
2. **ACP**タブに切り替える
3. **プリセットから追加**ドロップダウンからエージェントツールを選択（Codex / OpenCode / Claude Codeなど）
4. プリセットがコマンドを自動入力する。右下の**保存**をクリックする

**エージェントツールを初めて使う場合**は、各ツールの公式ドキュメントを参照してインストールされたい。

| エージェント | インストールガイド |
|-------|-------------------|
| **OpenCode** | [opencode.ai docs](https://opencode.ai/docs) |
| **Codex** | [OpenAI Codex docs](https://platform.openai.com/docs) |
| **Claude Code** | [Anthropic docs](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Google docs](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Alibaba Cloud docs](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ 詳細は[ACPバックエンド設定](#doc/backends%2Facp)を参照

### MinerUバックエンド（PDF解析用）

MinerU WorkflowはPDFをMarkdownに変換でき、後続のすべての文献分析の理想的な前処理ステップとなる。設定は簡単である。

1. [mineru.net](https://mineru.net)にアクセスしてアカウントを登録し、**API → API管理**からAPIトークンを取得
2. **ツール → [バックエンドマネージャー](#doc/backends%2Fbackend-manager)**を開く
3. **Generic HTTP** タブで **プリセットから Generic HTTP Profile を追加** をクリックし、`MinerU Official` を選ぶ。
4. API トークンを入力する。認証方式は `bearer`、タイムアウトは `600000` ミリ秒のままにする。
5. 右下の**保存**をクリック

→ 詳細は[MinerU使用ガイド](#doc/workflows%2Fmineru)を参照

### 代替案：DockerデプロイのSkill-Runner

永続的なバックグラウンド実行やLAN内共有が必要な場合は、[DockerでSkill-Runnerをデプロイ](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment)できる。デプロイ後、SkillRunnerタブでバックエンドインスタンスを追加する。

> 詳細な操作手順は[バックエンドマネージャー](#doc/backends%2Fbackend-manager)を参照。

## 3. 完全なWorkflow

以下に完全なエンドツーエンドのWorkflowを示す。各ステップを順番に試すことを推奨する。まず、ライブラリからPDF添付ファイル付きの論文を1つ選択する。

### ステップ1：PDF → Markdown（MinerU）

この論文を右クリック（またはPDF添付ファイルを直接右クリック）し、**Zotero Agents → MinerU**を選択する。少し待機すると、論文内容の`.md`ファイルがPDFと同じディレクトリに生成される。

初回は MinerU のプロファイルを選び、PDF を 1 件だけ処理する。生成された Markdown 添付ファイルを開き、論文の本文を読めることを確認してから一括処理に進む。

### ステップ2：組み込みMarkdownリーダーを試す

Zoteroの添付ファイルリストで新しく生成された`.md`ファイルを見つけ、**ダブルクリックして組み込みリーダーで開く**。アウトラインナビゲーション、検索、数式レンダリング、コード構文ハイライト機能を備えている。組み込みリーダーを使用したくない場合は、環境設定で無効にしてシステムのデフォルトオープナーに戻せる。

→ 詳細は[組み込みMarkdownリーダー](#doc/markdown-reader)を参照

### ステップ3：文献分析を実行

実行設定で Skill-Runner または ACP バックエンドを選び、モデルとモードを確認してから開始してください。

この論文を右クリック（または`.md`添付ファイルを直接右クリック）し、**Zotero Agents → Literature Analysis**を選択する。 完全な分析では、親アイテムの下に次の 4 種類のノートが作成または更新される。

| ノート | 内容 |
|------|---------|
| **Digest** | 論文のダイジェスト — 研究背景、方法、結果、結論 |
| **References** | 構造化された参考文献 — 表形式の引用リスト |
| **Citation Analysis** | 引用分析レポート — 引用の文脈と引用意図の分類 |
| **論文評価** | 総合点、信頼度、評価項目別の内訳。 |

4 種類の結果がそろい、評価が有効なら、その論文はスキップする。評価だけが欠けているか無効な場合は評価のみを再生成し、他の 3 件のノートの更新やタグの正規化は行わない。要約・参考文献・引用分析のいずれかが欠けている場合は完全な分析を実行する。

→ 詳細は[Literature Analysis](#doc/workflows%2Fliterature-analysis)を参照

### ステップ4：対話型文献解説

この論文について質問がある場合は、右クリックして**Zotero Agents → Literature Explainer**を選択する。 回答は出典と照合されます。結論を利用する前に、引用箇所と不確実な点を確認してください。 サイドバーで質問し、学習ノートが必要なら対話を終える前に作成を依頼する。

→ 詳細は[Literature Explainer](#doc/workflows%2Fliterature-explainer)を参照

### ステップ5：深読

重要な論文を徹底的に体系的に読む必要がある場合は、右クリックして**Zotero Agents → Deep Reading**を選択する。エージェントが洗練されたスタンドアロンのHTMLドキュメントを生成する。セクション分析、重要概念、参考文献、日英翻訳を含む。ライブラリ情報で充実させられ（利用可能な場合）、このドキュメントはより広範な研究コンテキスト、関連概念、重要な質問も運ぶ。

→ 詳細は[Deep Reading](#doc/workflows%2Fliterature-deep-reading)を参照

### ステップ6：トピック統合 — 個別の論文から全体像へ

ライブラリが一定の規模に達し、関連する論文にすべて文献分析とタグ正規化を適用した後、トピック統合を作成できる。

ダッシュボードから **トピック統合を作成** を実行し、調べたい問いを入力します。レポートの参考文献を開き、各主張の根拠となる論文と、手元の文献では判断できない点を確認してください。

→ 詳細は[Topic Synthesis](#doc/workflows%2Ftopic-synthesis)を参照

## 次のステップ

- **バッチ処理**: ライブラリの論文に対して[Literature Analysis](#doc/workflows%2Fliterature-analysis)を一括実行し、統合の基盤を構築
- **タグシステム**: [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper)を使用して制御語彙を作成し、メタデータを標準化
- **グラフ探索**: [Synthesis Workbench](#doc/synthesis%2Findex)で引用ネットワークを可視化
- **カスタム開発**: [Custom Workflows](#doc/workflows%2Fcustom%2Findex)を参照して独自のWorkflowを作成
- **問題報告**: [GitHub](https://github.com/leike0813/zotero-agents/issues)または[Gitee](https://gitee.com/leike0813/zotero-agents/issues)で問題を報告
