# Synthesis Workbench 概要

Synthesis Workbench は、Zotero Agents が提供する文献深部分析プラットフォームである。ライブラリを構造化された知識ネットワークに変換し、トピック統合、引用分析、概念管理、統制語彙管理をサポートする。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench ホーム" title="Synthesis Workbench ホーム" loading="lazy" /><figcaption>Synthesis Workbench ホーム</figcaption></figure>

## 開き方

1. **ツールバーボタン**または**メニュー**から Dashboard / Synthesis Workspace を開く
2. Workspace Tab で **Synthesis** ビューに切り替える

## 全サーフェス（ページ）

Synthesis Workbench は 8 つのサーフェスで構成され、それぞれ異なる機能ビューを提供する。

| サーフェス | 機能 | ドキュメント |
|------------|------|-------------|
| **ホーム** | ライブラリの統計、WebDAV 同期と検索サービスの状態、注目のトピックを確認する | [詳細](#doc/synthesis%2Fhome) |
| **トピック** | トピックリストと管理：3 つのビューモード（グラフ/グリッド/リスト）、トピックの作成と更新、トピック検索と並び替え | [詳細](#doc/synthesis%2Ftopic-synthesis) |
| **概念** | 概念知識ベース管理：概念/意味/別名/関係の 4 層構造、トピックグラフやリーダーにオーバーレイ可能 | [詳細](#doc/synthesis%2Fconcepts) |
| **グラフ** | 引用グラフの可視化（力指向/放射状/コンポーネント — 3 つのレイアウト）、トピックフィルタリングとノード/エッジ操作 | [詳細](#doc/synthesis%2Findex-and-citation) |
| **インデックス** | 正規参考文献インデックス：論文レジストリビュー（論文リスト + 引用行 + バインディング状態）、正規参考文献ビュー（検索/統合/リダイレクト/重複排除） | [詳細](#doc/synthesis%2Findex-and-citation) |
| **ベクトル検索** | 論文やトピックの節を意味で検索し、公開済みインデックスの内容を確認・更新する | [詳細](#doc/synthesis%2Findex-and-citation#vector-search) |
| **タグ** | 統制タグ語彙管理 + 自動タグ提案の承認 | [詳細](#doc/synthesis%2Ftags) |
| **レビュー** | レビューハブ：3 つのサブタブ — 引用マッチレビュー（バインディング提案の承認/却下）、概念レビュー、トピックグラフ関係レビュー | [詳細](#doc/synthesis%2Freview) |

[トピック](#doc/synthesis%2Ftopic-synthesis)から詳細を開くとリーダーが表示される。概要、分類、主張、比較、今後の方向性、カバレッジ、参考文献、レポートの 8 つの節を読める。

## コアコンセプト

### データの保存先

アイテム、メタデータ、タグ、コレクション、ノート、添付ファイル、標準の関連付けは Zotero ライブラリが管理する。Synthesis は派生インデックスとレビュー状態を SQLite に、適用済みのトピックをバージョン別のディレクトリに保存する。

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**
│       ├── sidecar/**
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

永続データのルートは `<Zotero Data>/zotero-agents/`。Reference Sidecar の記録、正規参考文献とその関連付け、グラフキャッシュ、レビュー結果は `state/synthesis.db` にある。各トピックを表示するときは、検証済みの `data/synthesis/topics/<topicPathId>/current` を使用する。検証に失敗しても、ほかのトピックは引き続き利用できる。

`data/synthesis/sidecar/` は旧データの移行、明示的なエクスポート、同期の準備、診断に使う。WebDAV が交換するのは永続化された成果物で、稼働中の SQLite データベースは転送しない。

ローカルにバックアップする場合は Zotero を終了し、データベースとトピックのファイルを含む `zotero-agents` フォルダーごと Zotero のデータディレクトリをコピーしてください。ディレクトリの外に保存したリンク添付ファイルは別途バックアップします。

### Reference Sidecar

Reference Sidecar は、各論文に添付されたアーティファクトのインデックスである。Workflow が文献アイテムを処理してダイジェスト、参考文献リスト、引用分析を生成すると、これらのアーティファクトは構造化ノート（Zotero Notes）としてアイテムに添付される。Sidecar システムはこれらのノートをスキャンし、アーティファクトの状態（完全/一部/欠落）をインデックスに記録する。

**Sidecar スキャンサイクル：** Sidecar は以下のタイミングでスキャンがトリガーされる。

- Workflow 実行完了後、アーティファクトが書き込まれた時点
- 明示的な Sidecar 更新操作がトリガーされた時点
- システム起動時に古い Sidecar データを検出した時点

**アーティファクト種別：**

| アーティファクト | 説明 |
|-----------------|------|
| `digest` | 論文ダイジェスト（Markdown） |
| `references` | 参考文献リスト（JSON） |
| `citation_analysis` | 引用分析レポート（JSON） |

Sidecar データは Canonical Reference Index の主要な入力源となる。システムは references アーティファクトから引用レコードを抽出し、正規参考文献を確立した後、ライブラリアイテムとのマッチングとバインディングを試みる。

### データフロー

```text
Zotero ライブラリ
├─ 文献分析・精読 → 成果物ノート（要約・参考文献・引用分析）→ Reference Sidecar のスキャン
│  └─ state/synthesis.db → 正規参考文献と関連付け、引用グラフとレビュー状態、概念・トピックグラフ・タグの表示
├─ トピックの適用 → data/synthesis/topics/<topicPathId>/current/** → トピック一覧とリーダー
├─ 選択した論文とトピックの内容 → ベクトル検索用インデックス
└─ 永続化された成果物 ← WebDAV 同期 → リモートコレクション
```

## 前提条件

ワークベンチを開くと現在のライブラリを確認できます。統合ワークフローを実行する際は、[公式ワークフローパッケージ](#doc/installation)をインストールし、ワークフローの設定で対応するバックエンドを選びます。ベクトル検索には専用の埋め込み接続とインデックスを使います。

## 次のステップ

- [論文とトピックを意味で検索](#doc/synthesis%2Findex-and-citation#vector-search)
- [埋め込み接続と索引対象の設定](#doc/preferences#vector-retrieval)
- [Home ダッシュボード](#doc/synthesis%2Fhome) — ライブラリ概要と同期状態を確認
- [タグ管理](#doc/synthesis%2Ftags) — 統制タグ語彙を管理
- [インデックスと引用グラフ](#doc/synthesis%2Findex-and-citation) — 参考文献インデックスと引用ネットワークについて学ぶ
- [トピック統合の作成](#doc/synthesis%2Ftopic-synthesis) — トピック分析を作成
- [レビューハブ](#doc/synthesis%2Freview) — 引用マッチ、概念、トピックグラフの提案をレビュー
- [概念知識ベース](#doc/synthesis%2Fconcepts) — コア概念を管理
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — 永続データ同期を設定
