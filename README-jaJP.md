<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub リリース" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <strong>日本語</strong> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">ドキュメント</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **リポジトリ履歴:** Zotero Agents は以前 **Zotero Skills** という名称でした。旧リポジトリは履歴リリースと移行記録のため https://github.com/leike0813/Zotero-Skills に残っています。

---

<p align="center">
  <strong>AI Agent が動かす、あなたの Zotero ライブラリ。</strong><br/>
  <sub>文献の検索、読解、整理、統合、執筆準備を、監査可能で再利用可能な研究知識に変えます。</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/クイックスタート-4_ステップ-2ea44f?style=for-the-badge" alt="クイックスタート" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/ダウンロード-最新_リリース-0366d6?style=for-the-badge" alt="ダウンロード" />
  </a>
</p>

---

Zotero Agents は AI Agent を Zotero に直接組み込み、エンドツーエンドの研究ワークベンチにします。論文はもはや孤立した PDF ではありません。精読のたびに、引用の突き合わせ、タグの判断、トピックのレビューが、構造化され検査可能なエビデンスとしてライブラリ内に蓄積されていきます。

研究上の判断はあなたが握ったまま、面倒な作業は Agent が引き受けます。**文献分析**を実行すれば、構造化ダイジェスト、参考文献表、引用分析、論文スコアを 1 回のパスで生成します。**文献検索取り込み**では、候補論文の発見・絞り込み・追加をあなたの承認後に進めます。タグを正規化し、ライブラリのルールに照らして書誌メタデータを修復します。**文献の深読み**を開けばインタラクティブな HTML 精読ビューが得られ、**トピックプランナー**と**トピック総説**で基礎研究、競合する手法、未解決のギャップを構造化レポートとプレゼンテーションスライドにまとめられます。

4 つのサブシステムがこのプラグインを支えています:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **プラガブルワークフロー** | **Assistant サイドバーとワークスペース** | **Synthesis Workbench** | **Host Bridge エコシステム** |
| プラグインシェルから独立してインストールされる疎結合なワークフローパッケージ。組み込み Agent、ACP、Skill-Runner、HTTP、ローカルステップに対応 | 組み込み Agent または ACP 経由でライブなライブラリコンテキストを相手に Agent とチャットし、スキル実行を監視し、グループ化されたモデルを切り替え、書き込み操作を承認 | 引用グラフ、正規参考文献、概念、タグ、トピックレポート/スライド、任意のベクトル検索を担う Rust ベースのネイティブ Sidecar | `zotero-bridge` CLI、MCP Server、同梱の Library Agent スキル、外部自動化向け Hermes Librarian プロファイル |

---

## クイックナビゲーション

| 目的 | ここから始める |
| --- | --- |
| インストールして最初のワークフローを実行したい | → [4 ステップクイックスタート](#4-ステップクイックスタート) |
| 論文を処理したい（ダイジェスト、スコア、翻訳、深読み） | → [コアワークフロー](#コアワークフロー) · [公式ワークフロー完全カタログ](#公式ワークフロー完全カタログ) |
| 引用グラフ、概念、ベクトル検索、トピックレビューを構築したい | → [Synthesis Workbench](#synthesis-workbench) |
| Zotero 内で Agent とライブラリについてチャットしたい | → [Assistant ワークスペースとサイドバー](#assistant-ワークスペースとサイドバー) |
| 外部 Agent（CLI、MCP、Library Agent、Hermes）を接続したい | → [Host Bridge、MCP と外部 Agent](#host-bridgemcp-と外部-agent) |
| Agent エンジンと Token コストを比較したい | → [AI エンジンとコスト](#ai-エンジンとコスト) |
| アーキテクチャを理解したい、または貢献したい | → [アーキテクチャ概要](#アーキテクチャ概要) · [開発者ドキュメント](#開発者ドキュメント) |
| 完全なユーザーマニュアル（9 言語）を読みたい | → [ドキュメントサイト](https://leike0813.github.io/zotero-agents/) |

---

## インストールとシステム要件

### システム要件

- [Zotero 7、9、または 10](https://www.zotero.org/download/)（`≥ 7.0`）
- **組み込み Agent（推奨）**: Zotero 内で ChatGPT プランまたはモデルサービスの API キーを直接利用。ローカルの Agent CLI や別個のバックエンドサービスは不要
- **ACP バックエンド（任意）**: ローカルにインストールされた任意の ACP 対応 Agent CLI、または `npx` 起動プリセット用の Node.js/npm
- **Skill-Runner バックエンド（任意）**: 実行中の [Skill-Runner](https://github.com/leike0813/Skill-Runner) インスタンス（Docker 推奨）
- **MinerU PDF 解析（任意）**: [MinerU](https://mineru.net) の API トークン（またはセルフホストの互換 HTTP エンドポイント）

> **Zotero バージョンのサポート:** 本番マニフェストは Zotero 7 から 10 を対象としています。自動実機ゲートでは、固定された代表リリース — **7.0.32**、**9.0.6**、**10.0.1** — を Windows x64 と Linux x64 で検証します。macOS Intel と Apple Silicon では、正式 XPI による Zotero 10 のスモークチェックを非ブロッキングのエビデンスとして実行します。代表バージョンのゲートは、過去のすべてのパッチリリースではなく、それらの正確なビルドを検証します。
>
> 開発版のマニフェストは Zotero 11 を許可しています。11.0.1 での実機検証は未完了です。公開済みのプラグインと公式ワークフローには引き続き Zotero 10 以前が必要です。

### バックエンドの種類

| バックエンドの種類 | 推奨度 | ユースケース | セットアップ |
| --- | --- | --- | --- |
| **組み込み Agent** | 🥇 第一選択 | Zotero 内で ChatGPT プランまたはモデルサービスの API キーを接続し、ローカル CLI なしで会話と対応ワークフローに利用 | `Zotero → 設定 → Zotero Agents` → **組み込み Agent の設定を開く**（またはバックエンドマネージャー → Built-in Agent） |
| **ACP** | 外部オプション | **38 個の組み込みプリセット**（OpenCode、Codex、Claude Code、Gemini CLI、Hermes、Qwen Code、Copilot、Kilo、Cursor など）を介してローカル Agent CLI に直接接続。任意で `npx` 管理キャッシュと分離環境を利用可能 | バックエンドマネージャー → ACP → **プリセットからACPプロファイルを追加** |
| **Skill-Runner (Docker)** | 常駐外部オプション | Zotero のライフサイクルから切り離された常駐バックグラウンドサービス。LAN 共有に対応 | Docker Compose でデプロイし、バックエンドマネージャーに Base URL を追加 |
| **Skill-Runner (ローカルワンクリック)** | ローカル代替 | Zotero とともに起動・停止し、Zotero を閉じると実行中のジョブも終了 | 設定でワンクリックデプロイ |

> 組み込み Agent は ChatGPT プランまたはモデルサービスの API キーを使用するため、各プロバイダーの利用規約が適用されます。最小限またはゼロのセットアップで使える組み込みバックエンドがほかに 2 種類あります。**Generic HTTP**（**MinerU** などの HTTP API ワークフローで使用され、`MinerU Official` プリセットを同梱）と **Pass-Through**（ノートのエクスポート/インポート、バンドル転送、タグ監査などの純粋なローカル操作）です。

---

## 4 ステップクイックスタート

### 1️⃣ プラグインのインストール

[Releases](https://github.com/leike0813/zotero-agents/releases) から `.xpi` ファイルをダウンロード → Zotero `ツール` → `アドオン` → ⚙️ → `ファイルからアドオンをインストール…` → Zotero を再起動します。

### 2️⃣ 公式ワークフローパッケージのインストール

プラグインはビジネスロジックをハードコードしない実行シェルとして提供されます。セットアップ直後に公式コンテンツパッケージをインストールしてください:

- Zotero の任意のアイテムを右クリック → `Zotero Agents` → **公式 Workflow パッケージをインストール**
- または `Zotero → 設定 → Zotero Agents` からいつでもインストール/更新できます

公式パッケージは 3 つのリリースチャンネル（`stable` / `beta` / `dev`）で独立して配布され、プラグインは起動時にパッケージ更新を自動的に確認します。

### 3️⃣ バックエンドの設定

**オプション A — 組み込み Agent（推奨）**

`Zotero → 設定 → Zotero Agents` → **組み込み Agent の設定を開く**（または `ツール → バックエンドマネージャー → Built-in Agent`）を開きます。**ChatGPT プランを使う** を選んでブラウザでログインしプラン利用を確認するか、**モデルサービスの API キーを使う** を選んでサービスと API キーを保存します。必要ならモデルを追加し、会話と Skill Run の既定モデルを選んで設定を閉じます。ローカルの Agent CLI は不要です。

**オプション B — 外部 ACP Agent を接続**

`ツール` → `バックエンドマネージャー` → **ACP** タブ → **プリセットからACPプロファイルを追加** → Agent を選択（例: OpenCode、Codex、Claude Code、Gemini CLI、Kilo Code）→ 必要に応じて `Use npx` または `Isolated environment` を切り替え → **保存**。

**オプション C — PDF → Markdown 用に MinerU を設定（任意、推奨）**

[mineru.net](https://mineru.net) で登録して API トークンを取得 → `ツール` → `バックエンドマネージャー` → **Generic HTTP** タブ → **プリセットから Generic HTTP Profile を追加** → `MinerU Official` を選択 → トークンを貼り付け → **保存**。

**オプション D — Docker Skill-Runner（常駐バックグラウンド実行向け）**

[Docker 常駐デプロイガイド](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment) に従ってデプロイし、バックエンドマネージャーの **SkillRunner** タブでインスタンスの Base URL を追加します。

### 4️⃣ 初回の会話とワークフローを始める

ツールバーまたは `ツール → サイドバーを開く` からサイドバーを開き、**会話** レーンで **Zotero Agent** に現在のアイテムやライブラリについて質問します。利用可能なモデルがない場合は **設定** をクリックして組み込み Agent の設定を開きます。

次に論文（またはその Markdown 添付）を右クリック → `Zotero Agents` → **文献分析** を実行します。送信前に実行設定でバックエンドとモデルを確認してください。バックエンドを明示選択していない場合、組み込み Agent に対応するワークフローは利用可能なモデルがあれば優先して使用し、保存済みまたは明示選択した外部バックエンドも引き続き利用できます。利用可能なモデルがない場合は、ワークフロー内から設定を開き、設定後に戻っても未保存の下書きは保持されます。完了すると、アイテムの下に 4 つの構造化ノートが表示されます: **要約**、**参考文献**、**引用分析**、**論文スコア**。

> オンボーディングの完全なウォークスルー: [はじめにガイド](https://leike0813.github.io/zotero-agents/getting-started)。

---

## コアワークフロー

日常的なワークフローは、Zotero のコンテキストメニューまたは Dashboard から起動します:

| ワークフロー | 機能 | トリガー |
| --- | --- | --- |
| **文献分析** ⭐ | **要約**、**参考文献**、**引用分析**、**論文スコア**のノートを生成し、タグ正規化へカスケード可能 | 論文 / `.md` を右クリック → `文献分析` |
| **文献解説** | 原文エビデンス、インライン引用、明示的な不確実性フラグに裏付けられたマルチターンの論文 Q&A。リクエストに応じて学習ノートを保存 | 論文を右クリック → `文献解説` |
| **文献の深読み** | セクション分析、概念、引用、任意のライブラリ補強を備えた、独立したインタラクティブ HTML 精読ドキュメントを生成 | 論文を右クリック → `文献の深読み` |
| **文献翻訳** | 用語集の制御と品質ゲートを伴い、構造を保ちながら学術論文を翻訳 | 論文を右クリック → `文献翻訳` |
| **文献メタデータ修正** | 識別子と学術検索エビデンスを用いて書誌メタデータを監査・修復 | アイテムを右クリック → `文献メタデータ修正` |
| **文献検索取り込み** | 学術ソースを検索し、あなたのレビューで候補を絞り込み、承認された論文を Zotero に取り込む | Dashboard → `文献検索取り込み` |
| **タグ初期化 / タグ正規化 / タグ監査** | 統制タグ語彙を構築し、アイテムごとにタグを推論・正規化し、ライブラリ全体のタグ準拠状況を監査 | Dashboard / アイテムを右クリック |
| **トピックプランナー & トピック総説** | ライブラリのトピックを増分的に計画し、3 ステップの統合パイプライン（準備 → コア強化 → 最終化）を実行し、論文の変化に応じてトピックを更新 | Dashboard → `トピックプランナー` / `トピック総説の作成` または `トピック総説の更新` |
| **原稿文献フレーミング & 研究バンドル** | Introduction / Related Work の LaTeX ドラフトを生成、またはレポート、出典、エビデンスをまとめたポータブルな研究パッケージをエクスポート | Dashboard → `原稿文献フレーミング` / `研究バンドルをエクスポート` |
| **MinerU PDF 解析** | PDF 添付ファイルを構造化 Markdown と抽出画像に変換 | PDF を右クリック → `MinerU` |
| **ノート & 文献バンドル転送** | 編集可能な Markdown ノートをエクスポート/インポート、または親アイテム、添付ファイル、ノート、ペイロードを ZIP 経由で Zotero インスタンス間で移動 | アイテムを右クリック / Workflow メニュー |

> **生成ノートについて:** 文献分析のノートは、アイテムと一緒に保存された構造化ペイロードからレンダリングされます。ノートの HTML を直接編集しても基盤のペイロードは更新されません。両者を同期させるには **ノートのエクスポート** → Markdown を編集 → **ノートのインポート** を使用してください。

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="要約ノート" width="100%" /><br/><sub>要約 — 論文要旨</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="参考文献ノート" width="100%" /><br/><sub>参考文献 — 文献目録</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="引用分析ノート" width="100%" /><br/><sub>引用分析 — 引用インサイト</sub></td>
</tr>
</table>
</p>

---

## 推奨研究フロー

生の PDF から構造化されたレビューへ進むには、次のステップを順番に実行します:

### 1. 統制語彙の定義

後続の分析実行を一貫した分類体系に揃えるため、まず **タグ初期化** から始めます:

```text
Dashboard → タグ初期化 → Agent と対話しながら研究領域の統制タグ語彙を定義
```

### 2. 論文の取り込み、クレンジング、分析

**文献分析** は、下流のあらゆる統合機能に供給される構造化アーティファクトを構築します:

```text
PDF を追加（または文献検索取り込みで一括発見）
  → アイテムを右クリック → 文献メタデータ修正（任意のメタデータクレンジング）
  → PDF を右クリック → MinerU（最高の抽出品質のため PDF → Markdown）
  → 論文を右クリック → 文献分析
     ├── 要約 + 参考文献 + 引用分析 + 論文スコア
     └── 有効時はタグ正規化が自動実行される
```

### 3. 引用の解決と引用グラフの構築

一連の論文を分析し終えたら:

```text
Synthesis Workbench → インデックス
  → Reference Sidecar を更新し、Advance Matching を実行（引用の重複排除）
  → レビューを開いて不確実なマッチを承認または却下し、判断を適用
  → グラフを開いて引用ネットワーク、PageRank、フロンティアスコアを確認
```

### 4. トピックの計画と統合

分析済みコーパスをトピックに整理し、深い統合レポートを生成します:

```text
Dashboard → トピックプランナー（任意: ライブラリを計画トピックとトピックグラフ関係にクラスタリング）
  → Dashboard → トピック総説の作成（新しい論文が届いたらトピック総説の更新）
  → Agent が 準備 → コア強化 → 最終化 を実行
  → Synthesis Workbench → トピック → リーダー / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="トピック総説 — 概要ページ" width="640" />
</p>

### 5. 研究成果の起草またはパッケージ化

```text
分析済みの論文とトピックを選択
  → Dashboard → 原稿文献フレーミング → LaTeX の Introduction と Related Work ドラフトを生成
  → または 研究バンドルをエクスポート → レポート、メタデータ、原文エビデンスの自己完結バンドルをエクスポート
```

### その他のシナリオ

<details>
<summary><b>1 本の論文について深く問い続ける — 文献解説</b></summary>

論文を右クリック → `文献解説`。サイドバーにインタラクティブなセッションが開き、回答は原文エビデンスに基づいて構成され、不確かな点には明示的なフラグが付きます。終了時に、セッションを学習ノートとして保存するよう Agent に依頼できます。

</details>

<details>
<summary><b>ライブなライブラリコンテキストで自由にチャット — ACP Chat</b></summary>

1 つ以上のアイテムを選択 → サイドバーの **ACP Chat** タブを開く → 設定済みの任意の ACP バックエンドとモデルを選択 → 選択したアイテム群またはより広いライブラリについて質問します。Host Bridge が構造化コンテキストを自動的に提供します。

</details>

<details>
<summary><b>論文とトピックをまたぐセマンティック & ハイブリッド検索 — ベクトル検索</b></summary>

`設定 → Zotero Agents` で埋め込みプロバイダーを設定（OpenAI 互換サービスやローカル Qwen3 モデルを含む 6 プロトコル、13 プリセット）→ `Synthesis Workbench → ベクトル検索` を開く → ベクトルインデックスを構築し、論文やトピックセクションをセマンティックに検索します。

</details>

<details>
<summary><b>コレクションのキュレーションとタグ準拠の監査</b></summary>

**コレクション収集** を使い、ライブラリの論文をコレクションの意味的スコープに照らして人手レビュー付きでマッチングします。**タグ監査** はいつでも実行でき、メタデータを変更せずにライブラリ全体の語彙準拠状況を検査します。

</details>

---

## 公式ワークフロー完全カタログ

<details>
<summary>公式ワークフロー 21 個 + Debug Probe を展開</summary>

Skill-Runner 契約を使用するワークフローは、**組み込み Agent、ACP、または Skill-Runner のバックエンド**で実行できます — 送信前に実行設定でバックエンド、モデル、モードを選択してください。下の「バックエンド」列は各ワークフローの外部オプションを示します。

### 文献処理

| ワークフロー | バックエンド | 説明 |
| --- | --- | --- |
| **文献分析** ⭐ | `ACP / Skill-Runner` | 要約、参考文献、引用分析、論文スコアのノートを生成し、任意でタグ正規化へカスケード |
| **文献解説** | `ACP / Skill-Runner` | エビデンス検証と学習ノート生成を備えたステートフルなマルチターン Q&A |
| **文献の深読み** | `ACP / Skill-Runner` | 概念、引用、任意のライブラリ補強を備えた独立したインタラクティブ HTML 精読ドキュメントを生成 |
| **文献翻訳** | `ACP / Skill-Runner` | 用語集管理と構造保持を備えた学術文献の翻訳 |
| **文献メタデータ修正** | `ACP / Skill-Runner` | 識別子と学術検索エビデンスを用いた書誌メタデータの監査と修復 |
| **文献検索取り込み** | `ACP / Skill-Runner` | 学術ソースを検索し、候補をレビューし、承認された論文を調査して Zotero に取り込む |
| **MinerU** | `Generic HTTP` | PDF 添付ファイルを構造化 Markdown と画像アーティファクトに変換 |

### 統合と執筆

| ワークフロー | バックエンド | 説明 |
| --- | --- | --- |
| **トピックプランナー** | `ACP / Skill-Runner` | ライブラリ文献を計画トピックとトピックグラフ関係に増分的に整理 |
| **トピック総説の作成** | `ACP / Skill-Runner` | 3 ステップシーケンス（準備 → コア強化 → 最終化）で構造化トピック総説を作成 |
| **トピック総説の更新** | `ACP / Skill-Runner` | 現在のスコープとライブラリの変化から既存のトピック総説を増分的に更新 |
| **原稿文献フレーミング** | `ACP / Skill-Runner` | 選択したトピックとエビデンスから Introduction と Related Work の LaTeX ドラフトを対話的に生成 |
| **研究バンドルのエクスポート** | `ACP / Skill-Runner` | トピックレポート、メタデータ、コアソース、分析ペイロードをポータブルな研究パッケージにまとめる |

### キュレーションとユーティリティ

| ワークフロー | バックエンド | 説明 |
| --- | --- | --- |
| **タグ初期化** | `ACP / Skill-Runner` | ライブラリのエビデンスから統制タグ語彙を対話的に作成 |
| **タグ正規化** | `ACP / Skill-Runner` | 既存タグを統制語彙に照らして正規化し、レビュー用の新規タグを提案 |
| **タグ監査** | `Pass-Through` | メタデータを変更せずにライブラリのタグを統制語彙と照合して監査 |
| **コレクション収集** | `ACP / Skill-Runner` | コレクションの意味に合致するライブラリ論文を検索し、承認されたものをコレクションに追加 |
| **ダイジェスト代表画像の追加** | `Pass-Through` | 分析済み文献から画像を選び、要約の代表図として添付 |
| **ノートのエクスポート** | `Pass-Through` | 生成された Zotero 分析ノートを編集可能な外部 Markdown ファイルにエクスポート |
| **ノートのインポート** | `Pass-Through` | 編集済みの外部分析ファイルをインポートし、生成された Zotero ノートを upsert |
| **文献バンドルのエクスポート** | `Pass-Through` | 選択した親アイテム、コレクション、またはライブラリを子グラフとペイロードごと 1 つのポータブル ZIP にエクスポート |
| **文献バンドルのインポート** | `Pass-Through` | 文献バンドル ZIP を検証し、アイテム、添付ファイル、ノートを対象ライブラリに調整して取り込む |

### 診断

| ワークフロー | バックエンド | 説明 |
| --- | --- | --- |
| **Debug Probe** | 複数 | シーケンスのハンドオフ、apply 契約、インタラクティブな選択、Host Queue、Host Bridge の接続性を検証する診断プローブ群 |

</details>

---

## Synthesis Workbench

コアワークフローは個々の論文の分析を助けますが、**Synthesis Workbench** はそれらの出力を永続的でクエリ可能な知識レイヤーに組織化します。

内部的には、Synthesis は 7 つのプラットフォーム向けのユニバーサル XPI に直接バンドルされた**ネイティブ Rust Sidecar** 上で動作します。重い処理 — 参考文献スキャン、グラフ再構築、ベクトルインデックス作成、WebDAV 同期 — は Zotero の UI スレッド外で、明示的な進捗、キャンセル、再試行、リカバリ制御を備えた永続的な **Public Maintenance Operation** として実行されます。再起動後、保留中の作業は外部の副作用を盲目的に再生するのではなく、明示的な継続を待ちます。

ワークベンチは完全な Workspace タブとして開き、**8 つのナビゲーションサーフェス**と **Topic Reader** を備えます:

| サーフェス | 機能 |
| --- | --- |
| **ホーム** | ライブラリ概要: インサイトカード、同期とメンテナンスの状態、レビューサマリー、アクティブなトピック |
| **トピック** | グラフ、グリッド、リストの各ビューでのトピック管理（作成 / 更新 / 閲覧 / 検索） |
| **概念** | 4 層の概念ナレッジベース（概念 / 義項 / エイリアス / 関係）。トピックグラフとリーダーに重ねて表示可能 |
| **グラフ** | 引用グラフの可視化（フォース / ラジアル / 連結成分レイアウト）。トピックフィルタ、中心性/フロンティア指標、スタンドアロン HTML エクスポート |
| **インデックス** | 正規参考文献インデックス: 論文レジストリ、引用バインディング、グローバル検索、マージ/重複排除/リダイレクト |
| **ベクトル検索** | 論文とトピックセクションをまたぐ任意のセマンティック & ハイブリッド検索。設定可能な埋め込み接続（ローカル Qwen3 モデルを含む 6 プロトコル、13 プリセット）に支えられる |
| **タグ** | 統制タグ語彙の管理と AI タグ提案の承認（昇格 / 破棄） |
| **レビュー** | 引用マッチ、概念提案、トピックグラフ関係の統合レビューキュー（承認 / 却下 / 一括適用） |

任意のトピックを開くと **Topic Reader** に入り、8 つの構造化セクション（*概要*、*分類*、*主張*、*比較*、*将来方向*、*カバレッジ*、*参考文献*、*レポート*）、**Topic Slides** プレゼンテーションモード、Zotero 外で共有するための**スタンドアロン HTML / Slides エクスポート**を利用できます。

ワークベンチには **WebDAV による永続バンドル同期** も組み込まれており、ライブの SQLite データベースを複製することなく、決定的な構造化アセット（タグ語彙、トピック総説、概念ナレッジベース、承認済みバインディング）をデバイス間で交換します。

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Synthesis Workbench ホーム" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="引用グラフ" width="100%" /></td>
</tr>
</table>

---

## Assistant ワークスペースとサイドバー

Zotero から離れることなく、3 つの統合インタラクションモードで Agent と協働できます。**バックエンドごとのお気に入りを備えたグループ化・検索可能なモデルピッカー**、**サイレント実行モード**、折りたたみ可能なステータスヘッダー、構造化された書き込み権限の承認を備えています:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — ライブなライブラリコンテキストとの永続的な会話</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — トランスクリプトと承認を備えたエンドツーエンドのローカル Agent ワークフロー実行</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — ホストされた Skill-Runner 実行の監視と対話</sub></td>
</tr>
</table>

---

## Host Bridge、MCP と外部 Agent

Zotero の起動時、プラグインはローカルの **Host Bridge** サービスをホストします。これにより外部 Agent（Codex、OpenCode、Claude Code、Hermes、カスタムスクリプト、自動化ランナー）が、ライブラリの読み取り、Synthesis インデックスの照会、ワークフローのトリガーを安全に行えます。

| 機能 | 説明 |
| --- | --- |
| **ライブラリと全文へのアクセス** | アイテム、ノート、添付ファイル、タグ、コレクションの読み取り、字句検索、許可された全文取得 |
| **ワークフローとキューの制御** | ネイティブ Host Queue を通じた Zotero ワークフローの発見、検証、トリガー、監視 |
| **Synthesis クエリ** | 引用グラフ、正規参考文献、概念、トピック、タグ、字句/セマンティックエビデンスの照会 |
| **MCP Server** | ACP および MCP クライアント向けに **100 個の公開ケイパビリティ**を構造化ツールとしてミラーする組み込み MCP Server |
| **ネイティブ CLI（`zotero-bridge`）** | 7 プラットフォーム向けのビルド済み Rust バイナリとして提供される **146 個のサブコマンド**（`win32-x64`、`darwin-x64`、`darwin-arm64`、`linux-x86`、`linux-x64`、`linux-arm`、`linux-arm64`） |
| **ローカルセキュリティ** | トークン認証 + Zotero 側の書き込み承認 + スコープ付きハンドル。ライブラリはローカルに留まります |

```mermaid
graph TD
    Agent([外部 Agent <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (トークン + 承認)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero ホストプロセス]
        HB --> API[ライブラリ & キュー API <br/> アイテム / ノート / 添付ファイル / ワークフロー]
        HB --> Synth[Synthesis ネイティブ Sidecar <br/> グラフ / 参考文献 / 概念 / トピック / 検索]
        HB --> MCP[MCP Server <br/> 100 個の公開ケイパビリティをミラー]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### エージェント向け三層サーフェス

Host Bridge はレイヤー化されたスキルアーキテクチャを公開し、外部 Agent が望む自律性のレベルで正確に統合できるようにします:

| レイヤー | サーフェス | 役割 |
| --- | --- | --- |
| **Minimum** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | ネイティブ `zotero-bridge` CLI + オフラインの機械可読コマンド契約（`surface describe` / `surface search`） |
| **Generic** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | XPI に同梱された 6 つのタスクスキル（`library-agent` コーディネーター + `query`、`acquisition`、`analysis`、`synthesis`、`curation`） |
| **Hosted** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | ローカルキャッシュ/ジャーナル、実行監視、通知、定期メンテナンスを備えた常駐 Hermes プロファイル |

---

## プラガブルワークフローエンジン

プラグイン自体は**汎用実行シェル**であり、すべてのドメインワークフローは外部パッケージとして提供されます:

- **疎結合コンテンツパッケージ**: プラグインのリリースを待たずに、公式ワークフローを `stable`、`beta`、`dev` チャンネルでインストール・更新
- **宣言的マニフェストとフック**: `workflow.json` と軽量 JS モジュールで、メタデータ、パラメータ、`validateSelection` ルール、`preflight`、`buildRequest`、`applyResult` フックを定義
- **シーケンスオーケストレーション**: ファイルハンドオフ、ワークスペース分離、リカバリを備えた複数スキルの連鎖
- **マルチバックエンドルーティング**: 同じ Skill-Runner 契約ワークフローを組み込み Agent、ACP、または Skill-Runner で実行。Generic HTTP と Pass-Through ワークフローも併存
- **11 言語ローカライズ**: 組み込み UI と公式ワークフローパッケージは `en-US`、`zh-CN`、`zh-TW`、`fr-FR`、`ja-JP`、`de`、`es-ES`、`pt-BR`、`ko-KR`、`it-IT`、`ru-RU` で提供

> カスタムワークフローのガイド: [カスタム Workflow ドキュメント](https://leike0813.github.io/zotero-agents/workflows/custom/)。

---

## 組み込み Markdown リーダー

Zotero 内の任意の `.md` 添付ファイルを**ダブルクリック**すると、外部エディタに切り替えることなく Zotero 内で直接読めます。

| 機能 | 説明 |
| --- | --- |
| **アウトラインナビゲーション** | 見出し階層（`h1`–`h4`）を解析し、クリック可能な左サイドバーのアウトラインを生成 |
| **全文検索** | 一致箇所をハイライトするキーワード検索 |
| **数式** | インラインおよびブロックの LaTeX 数式を KaTeX でレンダリング |
| **コードハイライト** | 主要言語に対応した `highlight.js` 構文ハイライト |
| **表示調整** | フォントサイズ（`12px`–`24px`）の調整と、ナロー（`860px`）/ ワイド（`1160px`）幅の切り替え |
| **クイックアクション** | Markdown ソースまたはファイルパスのコピー、システムの既定アプリで開く |
| **自動テーマ** | Zotero のライト/ダークテーマに自動追従 |

`markdown-it` でレンダリングし、HTML サニタイズを適用します。組み込みリーダーは設定でいつでも無効化でき、OS の既定アプリに戻せます。

<p align="center">
  <img src="assets/markdown-reader.png" alt="組み込み Markdown リーダー" width="640" />
</p>

---

## AI エンジンとコスト

Zotero Agents は特定のモデルベンダーに縛りません。組み込み Agent で ChatGPT プランまたはモデルサービスの API キーを Zotero 内で直接利用するか、お使いの Agent サブスクリプション、Coding Plan、無料枠、API キーを外部バックエンド経由で接続できます — **中間業者なし、トークン課金の上乗せなし**。バックエンドマネージャーには、主要な Coding Agent と CLI をカバーする **38 個の組み込み ACP プリセット**があります。

### Token コストが気になりますか

すべての公式スキルは構造化契約と検証ゲートを備えて設計されており、**小型モデルやローカル配備のモデルでも信頼できる結果**を出せます。日常の論文処理に最も高価なフロンティアモデルは必要ありません。

### コストの目安

| 選択肢 | コスト | 説明 |
| --- | --- | --- |
| **Kilo Code Auto Free** | 無料 | 組み込みの Auto Free モードが、API キーなしで各リクエストを利用可能な無料モデルにルーティング |
| **OpenCode Zen / OpenRouter Free** | 無料 | OpenCode Zen の組み込み無料モデル、または OpenRouter 経由の無料枠モデル（レート制限あり、コストゼロ） |
| **DeepSeek V4 Flash** | 約 ￥2 / 論文 | 従量課金。文献分析のフル実行は 1 論文あたり ￥2 未満 |
| **Coding Plan** | 月額固定 | 使用量ベースの Coding Plan（例: Bailian、Zhipu）を Coding Agent 経由で呼び出すと、バッチ処理が安価に |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | $10/月（初月 $5） | 大量の DeepSeek V4 Flash クォータ。[このリンク](https://opencode.ai/go?ref=SZDFT9GZKW)から購読すると、あなたと作者の双方に $5 のクレジット |

### 無料枠の制限

| 制限 | 想定される動作 |
| --- | --- |
| **レート制限** | プロバイダーの負荷に応じておよそ 5–20 リクエスト/分に制限され、バッチ実行はその分遅くなる |
| **同時実行** | 通常は同時 1 リクエストに制限され、同時に走らせたワークフローはキューに入るか失敗する可能性 |
| **モデルの可用性** | ピーク時間帯には無料プールが枯渇することがある（`model unavailable` / `capacity exceeded`） |
| **モデルのローテーション** | プロバイダーが予告なくバックエンドモデルを切り替え、実行ごとに品質が変動することがある |
| **SLA なし** | 無料エンドポイントには稼働保証がない |

> 信頼できるバッチ処理には、低コストの有料プラン（OpenCode Go や Coding Plan）が、節約できる時間で十分に元が取れます。

### 主要エンジンの比較

| エンジン | 最適な用途 | コスト | 推奨度 |
| --- | --- | --- | --- |
| **Codex** | 速度と分析品質のバランスに優れ、思考ストリーム表示に対応 | 無料枠（制限付き）/ 有料 | ⭐⭐⭐ 第一選択 |
| **Kilo Code** | 組み込み Auto Free モードと XDG 分離設定。有料 API キーにも対応 | **無料**（Auto Free）/ 有料 | ⭐⭐⭐ 無料の最有力 |
| **OpenCode** | Qwen3.5-Plus / Kimi-K2.5 / GLM-5 で文献処理に強く、Zen 無料枠、OpenRouter、[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) に対応 | 無料（Zen / OpenRouter）または低コスト（Go） | ⭐⭐⭐ 強く推奨 |
| **Qwen Code** | Alibaba エコシステムのユーザーに最適。Bailian Coding Plan との組み合わせ | プラン次第 | ⭐⭐ オプション |
| **Gemini CLI** | 軽量タスクや探索的タスク | 無料枠あり | ⭐ 一般的 |
| **Claude Code** | 指示追従の精度が高いが、大規模バッチでは遅く高コスト | 有料 | 必要に応じて |

> 38 個のプリセットの完全な説明は [ACP バックエンド設定](https://leike0813.github.io/zotero-agents/backends/acp)、ホスト型エンジンのセットアップは [Skill-Runner エンジンシステム](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) を参照してください。

---

## アーキテクチャ概要

<details>
<summary>アーキテクチャ図を展開</summary>

```mermaid
flowchart TD
    Trigger([ユーザー / 外部トリガー: メニュー · Dashboard · サイドバー · Host Bridge]) --> Context[選択コンテキスト]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[ワークフローエンジン]

    subgraph Metadata [疎結合コンテンツパッケージ]
        Manifest[workflow.json + フックスクリプト]
        Config[バックエンドルーティング: 組み込み Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[プロバイダーレジストリ] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[プロバイダーを解決]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(タスクキュー <br/> FIFO + 同時実行制御)]

    Queue --> RunType{実行タイプ}
    RunType -->|単一| Single[単一実行]
    RunType -->|シーケンス| Seq[シーケンス実行]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult フック]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero ホストハンドラー <br/> ノート · タグ · 添付ファイル · アイテム]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis Sidecar <br/> SQLite · 引用グラフ · トピック · ベクトルインデックス]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**設計原則:** Zotero ライブラリはライブラリに関する事実の唯一の情報源であり続けます。ワークフローパッケージがドメインロジックを宣言し、プラグインが実行と承認をオーケストレーションし、同梱の Rust Sidecar が Synthesis の永続化と重い計算を担います。

</details>

---

## 現在のスコープと注意事項

| 領域 | 現在のステータス |
| --- | --- |
| **Zotero プラットフォームマトリクス** | ブロッキングな実機 CI は Windows x64 と Linux x64 上の Zotero 7.0.32、9.0.6、10.0.1 をカバー。macOS Intel/Apple Silicon の Zotero 10 は正式 XPI スモークチェックを非ブロッキングエビデンスとして実行 |
| **ベクトル検索（任意）** | 埋め込み設定（6 プロトコル、13 プリセット）、ローカルベクトルインデックス、ハイブリッド検索は実装済みで、設定するまで無効。実際のプロバイダーベンチマークと大規模ライブラリのコールドディスクレイテンシプロファイルは引き続き収集中 |
| **WebDAV 同期** | ライブの SQLite ファイルをコピーせずに決定的な永続アセットを交換。手動同期と `<Zotero Data>/zotero-agents/` の定期的なローカルバックアップを推奨 |
| **大規模ライブラリ** | Rust Sidecar へのオフロードで UI の応答性を維持しつつ、1 万件超のアイテムを対象とした正式なベンチマーク調整は継続中 |

> バグやエッジケースを見つけた場合は、[GitHub Issues](https://github.com/leike0813/zotero-agents/issues) で issue を作成してください。

---

## 開発者ドキュメント

<details>
<summary>ローカル開発ガイドとドキュメント索引を展開</summary>

### 前提条件

- **Node.js ≥ 24**（`package.json` の `engines.node`）
- **Rust ツールチェーン**（Synthesis Sidecar、`zotero-bridge` CLI、Windows ACP WebSocket ブリッジをローカルでビルドする場合に必要）
- `.env` に設定されたローカル Zotero インストール（実機ホスト開発と Zotero E2E テスト用）

### よく使うコマンド

```bash
npm install               # ワークスペースの依存関係をインストール
npm start                 # ウォッチ付き開発サーブ + 自動管理 Mock Skill-Runner + Zotero 起動
npm run start:direct      # ビルド済みプラグインで Zotero を直接起動（ウォッチ/モックなし）
npm run harness:ui        # 読み取り専用ブラウザ UI Harness（http://127.0.0.1:5177、Zotero 不要）
npm run lint:check        # Prettier + ESLint チェック
npm run test:node         # シャード化された Node 単体 & 契約テスト（高速なローカルループ）
npm run test:lite         # 実際の Zotero lite 回帰（core / ui / workflow）
npm run test:full         # 完全な Zotero 回帰 + System E2E
npm test                  # 完全な定例ゲート（ガバナンス + native stage1 + Node + Rust + Zotero full/E2E）
npm run build             # フレッシュネスチェック + ヘルプドキュメント + プラグイン/XPI ビルド + 型チェック
```

グループ化された完全なコマンドカタログは [package.json](package.json) の `scriptComments` を参照してください（メンテナ向けコマンドが先頭、続いてエージェント/内部スクリプト）。

### ドキュメント索引

| ドキュメント | 説明 |
| --- | --- |
| [アーキテクチャフロー](docs/architecture-flow.md) | エンドツーエンドの実行パイプライン概要 |
| [開発ガイド](docs/dev_guide.md) | コアモジュール、設定モデル、実行チェーン |
| [ワークフローコンポーネント](docs/components/workflows.md) | マニフェストスキーマ、フック、`validateSelection`、実行セマンティクス |
| [プロバイダーコンポーネント](docs/components/providers.md) | プロバイダー契約とリクエストタイプ |
| [ACP バックエンドプリセット](docs/components/acp-backend-presets.md) | 38 個の ACP プリセット、管理された `npx` キャッシュ、分離ルール |
| [Host Bridge CLI マニュアル](docs/host-bridge-cli.md) | 接続、コマンド、ハンドル、承認、プロトコル |
| [Host Bridge Agent サーフェス](docs/components/host-bridge-agent-surfaces.md) | 三層のエージェント向けアーキテクチャとガバナンス |
| [Synthesis レイヤー](docs/synthesis-layer/README.md) | Rust ネイティブ Sidecar、ドメインモデル、引用グラフ、概念、ベクトル検索、WebDAV |
| [テストフレームワーク](docs/testing-framework.md) | デュアルランタイムスイート、Node シャード、詳細なストレスプローブ、CI ゲート |
| [Zotero E2E ガイド](docs/dev/zotero-e2e.md) | 実機 E2E セットアップ、ストレステスト、ネイティブクラッシュ診断 |

</details>

---

## ユーザードキュメント

完全なユーザーマニュアルは [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) で公開されています（9 言語で利用可能）。

インストール、公式コンテンツパッケージ、組み込み Agent / ACP / Skill-Runner / Generic HTTP バックエンドのセットアップ、バックエンドマネージャー、すべての公式ワークフロー、Dashboard、Assistant サイドバー、Synthesis Workbench、ベクトル検索、WebDAV 同期、Host Bridge / MCP / Hermes Librarian、設定、カスタムワークフロー開発をカバーしています。

---

## ライセンス

[AGPL-3.0-or-later](LICENSE)

## 謝辞

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) をベースに構築
- [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit) を使用
- [@windingwind](https://github.com/windingwind) によるプラグインエコシステムのサポートを受けています
