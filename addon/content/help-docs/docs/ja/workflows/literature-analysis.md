# Literature Analysis

## 目的

PDF または Markdown から要約、参考文献リスト、引用分析、論文評価を生成します。

**Literature Analysisはエージェント型文献管理の基盤です** — 取り込んだすべての論文はこのWorkflowを実行すべきです。各論文に構造化された知識基盤を確立し、引用グラフやTopic Synthesisなどのすべての高度な機能はこのWorkflowの出力に依存します。

実行設定で Skill-Runner または ACP バックエンドを選び、モデルとモードを確認してから開始してください。

:::tip ベストプラクティス
- **先にMarkdownを抽出**: Literature Analysisを実行する前に、[MinerU](#doc/workflows%2Fmineru)を使用してPDFをMarkdownに変換することを推奨します。元のMarkdownは、論文構造のAI理解を大幅に向上させます。
- **先にタグ語彙を初期化**: 最初のLiterature Analysisの前に、[Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper)を実行して統制されたタグ語彙を初期化することを推奨します。これにより、分析パイプライン内の自動タグ正規化が最大の効果を発揮します。
:::

## ユースケース

- 新しい論文を読む際に、主要な内容の要約を素早く得る
- 論文の完全な参考文献リストを収集する
- 論文の引用コンテキストと引用意図を分析する

## 入力制約

| 制約タイプ | 説明 |
|---------|------|
| 入力ユニット | 添付ファイル |
| 受付タイプ | `text/markdown`、`text/x-markdown`、`text/plain`、`application/pdf` |
| 親あたり上限 | 最大1つの添付ファイル |

### 実行方法

- PDFまたはMarkdownの添付ファイルを直接選択
- 親アイテムとその添付ファイルを同時に選んだ場合は親の選択を優先します。ファイルは `createdAt` の古い順、同時刻ならファイル名順に並べます。最初の PDF と拡張子を除く名前が一致する Markdown を選び、一致しなければ最初の Markdown を使います。Markdown がなければ最初の PDF を使います。

## 実行フロー

```
1. リクエスト構築
   └── 選択したバックエンドにファイルを送信
       └── skill_id: "literature-analysis"を呼び出し

2. バックエンドで処理
   └── ドキュメント内容を解析
       └── 完全な分析の出力
           ├── digest.md          （文献ダイジェスト）
           ├── references.json    （参考文献リスト）
           ├── citation_analysis.json （引用分析）
           └── literature_score.json (論文評価)

3. 結果返却
   └── バンドル（zip）をダウンロード
       └── result.jsonとartifacts/を含む
```

### 実行モード

完全自動で、ユーザーの操作は不要です。送信して完了を待つだけです。

4 種類の結果がそろい、評価が有効なら、その論文はスキップする。評価だけが欠けているか無効な場合は評価のみを再生成し、他の 3 件のノートの更新やタグの正規化は行わない。要約・参考文献・引用分析のいずれかが欠けている場合は完全な分析を実行する。

### 実行設定

- `execution.mode`: `auto` — 自動実行、ユーザーの操作は不要
- `skillrunner_mode`: `auto` — 非インタラクティブモード

## 推定所要時間

| シナリオ | 推定時間 |
|------|---------|
| 標準的な参考文献フォーマット | 6〜10分 |
| 非標準的な参考文献フォーマット | 12〜18分 |

所要時間は主に参考文献フォーマットが標準化されているかに依存します — フォーマットが標準化されているほど（ScienceDirect、IEEEなどの主要ジャーナルからの引用）、AI解析が高速になります。論文の長さは比較的minorな影響しかありません。

## 出力

完全な分析では、親アイテムの下に次の 4 種類のノートが作成または更新される。

### 1. ダイジェストノート

- タイプ: `data-zs-note-kind="digest"`
- 内容: 研究背景、方法、結果、結論を涵蓋するHTMLレンダリングされた文献ダイジェスト

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_digest.webp" alt="Literature Analysisダイジェストノート" title="Literature Analysisダイジェストノート" loading="lazy" /><figcaption>Literature Analysisダイジェストノート</figcaption></figure>

:::info ノート内容について
ノートに表示される内容は、バックエンドデータから**レンダリング**されたものです。Zoteroでノートの内容を直接変更しても、実際のバックエンドデータは**変更されません**。分析結果を編集するには、[Export/Import Notes](#doc/workflows%2Fexport-import-notes)機能を使用して、エクスポート→修正→再インポートを行ってください。
:::

### 2. 参考文献ノート

- タイプ: `data-zs-note-kind="references"`
- 内容: 参考文献HTMLテーブル（番号、年、タイトル、著者、出典、ロケーター）

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_references.webp" alt="Literature Analysis参考文献ノート" title="Literature Analysis参考文献ノート" loading="lazy" /><figcaption>Literature Analysis参考文献ノート</figcaption></figure>

### 3. 引用分析ノート

- タイプ: `data-zs-note-kind="citation-analysis"`
- 内容: 引用コンテキストと引用意図分類を含む引用分析レポート

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_citation-analysis.webp" alt="Literature Analysis引用分析ノート" title="Literature Analysis引用分析ノート" loading="lazy" /><figcaption>Literature Analysis引用分析ノート</figcaption></figure>

### 4. 論文評価

`data-zs-note-kind="literature-score"`

総合点、5 段階の星評価、信頼度、信頼度で補正した点数、項目別の内訳が表示されます。画像を扱える場合はレーダーチャートも表示されます。

## パラメータ

| パラメータ | タイプ | 説明 | デフォルト |
|------|------|------|--------|
| `language` | string | 出力言語 | `zh-CN` |
| `auto_tag_regulator` | boolean | 文献分析後に[Tag Regulator](#doc/workflows%2Ftag-regulator)を自動的にカスケードするかどうか。**有効化を推奨** | `true` |
| `auto_tag_infer_tag` | boolean | タグ正規化をカスケードする際、AIに新しいタグの推論を許可するかどうか（`auto_tag_regulator`が有効な場合のみ表示） | `true` |

`language`の利用可能な値: `zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`de-DE`、`fr-FR`、`es-ES`、`ru-RU`。カスタム入力も対応。

## モデル推奨

🔴 **テキスト理解力の高い**モデルを推奨。バックエンドがサブエージェント委任（Claude Code、Codexなど）に対応している場合、ダイジェスト、参考文献リスト、引用分析を並列処理でき、総所要時間を大幅に短縮できます。

## 依存関係

- 選択したバックエンドで利用するスキル `literature-analysis`

## 関連Workflow

- [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) — 最初の分析前に統制されたタグ語彙を初期化
- [MinerU](#doc/workflows%2Fmineru) — PDFを先にMarkdownに変換して最高の分析品質を得る
- [Interactive Literature Explainer](#doc/workflows%2Fliterature-explainer) — AIとの対話による文献の深い理解
- [Export/Import Notes](#doc/workflows%2Fexport-import-notes) — 分析成果物をエクスポートして編集、またはZoteroインスタンス間で移行
- [Tag Regulator](#doc/workflows%2Ftag-regulator) — タグ正規化を独立して実行（Literature Analysisから自動的にカスケード可能）
