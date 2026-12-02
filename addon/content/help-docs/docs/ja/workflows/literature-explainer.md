# Interactive Literature Explainer

## 目的

論文について質問し、後で読み返したい内容を学習ノートにまとめるよう依頼できます。

:::tip 回答の根拠を確認する
回答は出典と照合されます。結論を利用する前に、引用箇所と不確実な点を確認してください。
:::

## ユースケース

- 論文を読んでいて理解できない概念や用語に出くわしたとき
- 論文の特定部分（手法、実験、導出）についてさらに深く掘り下げたいとき
- AIと共に論文の推論と貢献をトレースするとき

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
       └── skill_id: "literature-explainer"を呼び出し

2. バックエンドで処理
   └── インタラクティブモードを起動
       └── ダッシュボードのチャットパネルを開く

3. ユーザー操作
   └── タスクダッシュボードでAIと対話
       └── メッセージを送信、返信を表示

4. 対話終了
   └── 対話を終えるときは、その旨をエージェントに伝えます。
```

### 操作フロー

1. Workflow開始後、タスクダッシュボードが自動的にチャットパネルを開きます
2. チャット入力で質問や指示を入力します
3. AIの返信がパネルにリアルタイムで表示されます
4. 学習ノートを残したい場合は、対話中に作成を依頼します。
5. 対話を終えるときは、その旨をエージェントに伝えます。

## 推定所要時間

対話のターン数に依存します。文献の読み込みと初期化に約1〜2分かかり、その後はリアルタイムで対話が進行します。

## モデル推奨

🟡 **ウェブ検索機能を持つ**モデルを推奨。Literature Explainerには組み込みのエビデンス検証機構があります — モデルがウェブを検索して論文内の引用や事実を検証できれば、検証品質が大幅に向上します。ウェブアクセスが利用できない場合、検証機能は大幅に制限されますが、文献内容に基づく推論やQ&Aは引き続き可能です。

## 出力

完了したタスクから学習ノートが返ると、親アイテムの下に新しいノートとして保存されます。

- タイプ: `data-zs-note-kind="conversation"`
- 内容: Q&A履歴（HTML形式）、学習ノートとして保持可能

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Literature Explainer学習ノート" title="Literature Explainer学習ノート" loading="lazy" /><figcaption>Literature Explainer学習ノート</figcaption></figure>

## パラメータ

| パラメータ | タイプ | 説明 | デフォルト |
|------|------|------|--------|
| `language` | string | 対話言語 | `zh-CN` |

利用可能な値: `zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`de-DE`、`fr-FR`、`es-ES`、`ru-RU`。カスタム入力も対応。

## 依存関係

- 実行設定で Skill-Runner または ACP バックエンドを選び、モデルとモードを確認してから開始してください。
- 選択したバックエンドで利用するスキル `literature-explainer`

## 関連Workflow

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — 文献ダイジェストを自動生成（先に実行することを推奨）
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — 構造化された深読ビューを生成
