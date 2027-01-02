<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">文件</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **儲存庫歷史：** Zotero Agents 原名 **Zotero Skills**。舊儲存庫保留在 https://github.com/leike0813/Zotero-Skills，用於查閱歷史版本與遷移記錄。

---

<p align="center">
  <strong>你的 Zotero 文獻庫，由 AI Agent 驅動。</strong><br/>
  <sub>把文獻搜尋、閱讀、整理、綜述與寫作準備，沉澱為可審核、可重複使用的研究知識。</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/快速開始-4_步上手-2ea44f?style=for-the-badge" alt="快速開始" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/下載安裝-最新_Release-0366d6?style=for-the-badge" alt="下載" />
  </a>
</p>

---

Zotero Agents 把 AI Agent 直接帶進 Zotero，讓整個文獻庫成為端到端的研究工作台。論文不再只是一堆彼此孤立的 PDF：每一次精讀、引文匹配、標籤決策與主題審閱，都會以結構化、可檢視的證據累積在你的文獻庫中。

研究判斷始終由你掌握，繁重的執行工作交給 Agent。執行一次**文獻分析**，即可產出結構化摘要、參考文獻表、引文分析與文獻評分；用**文獻搜尋與匯入**探索、篩選並在你核准後加入候選論文；依文獻庫規則規範標籤並修復書目中繼資料；開啟**文獻精讀**取得可互動的 HTML 精讀檢視；再以**主題規劃器**與**主題綜述**梳理奠基文獻、競逐方法與研究缺口，輸出結構化報告與簡報投影片。

外掛由四個子系統驅動：

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **可插拔工作流程** | **Assistant 側邊欄與工作區** | **Synthesis 文獻綜述工作台** | **Host Bridge 外部生態** |
| 業務邏輯以獨立工作流程包安裝，與外掛本體解耦，支援內建 Agent、ACP、Skill-Runner、HTTP 與本機步驟 | 透過內建 Agent 或 ACP 圍繞即時文獻庫上下文與 Agent 對話、監看 Skill 執行、分組切換模型並審批寫入操作 | 由 Rust 原生 Sidecar 驅動，承載引文圖譜、規範參考文獻、概念、標籤、主題報告／投影片與選用向量搜尋 | `zotero-bridge` CLI、MCP Server、內建 Library Agent Skills 與 Hermes Librarian 設定檔，供外部自動化使用 |

---

## 快速導覽

| 我想要… | 從這裡開始 |
| --- | --- |
| 安裝並執行你的第一個工作流程 | → [4 步快速上手](#4-步快速上手) |
| 處理單篇論文（摘要、評分、翻譯、精讀） | → [核心工作流程](#核心工作流程) · [官方完整工作流程清單](#官方完整工作流程清單) |
| 建構引文圖譜、概念、向量搜尋與主題綜述 | → [文獻綜述工作台](#文獻綜述工作台) |
| 在 Zotero 內圍繞文獻庫與 Agent 對話 | → [Assistant 工作區與側邊欄](#assistant-工作區與側邊欄) |
| 接入外部 Agent（CLI、MCP、Library Agent、Hermes） | → [Host Bridge、MCP 與外部 Agent](#host-bridgemcp-與外部-agent) |
| 比較不同 Agent 引擎與 Token 成本 | → [AI 引擎與費用](#ai-引擎與費用) |
| 了解架構或參與貢獻 | → [架構概覽](#架構概覽) · [開發者文件](#開發者文件) |
| 閱讀完整使用者手冊（9 種語言） | → [文件站](https://leike0813.github.io/zotero-agents/) |

---

## 安裝與系統需求

### 系統需求

- [Zotero 7、9 或 10](https://www.zotero.org/download/)（`≥ 7.0`）
- **內建 Agent（推薦）**：在 Zotero 內直接使用 ChatGPT 方案或模型服務 API Key，無需安裝本機 Agent CLI 或獨立後端服務
- **ACP 後端（選用）**：本機已安裝任意支援 ACP 的 Agent CLI，或具備 Node.js／npm 以透過 `npx` 啟動預設
- **Skill-Runner 後端（選用）**：執行中的 [Skill-Runner](https://github.com/leike0813/Skill-Runner) 執行個體（推薦 Docker）
- **MinerU PDF 解析（選用）**：[MinerU](https://mineru.net) API Token（或相容的自架 HTTP 端點）

> **Zotero 版本支援：** 正式 manifest 涵蓋 Zotero 7 至 10。自動化實機門檻在 Windows x64 與 Linux x64 上驗證固定的代表版本——**7.0.32**、**9.0.6** 與 **10.0.1**。macOS Intel 與 Apple Silicon 以正式 XPI 的 Zotero 10 smoke 檢查作為非阻斷證據。代表版本門檻驗證的是這些確切建置，而非每一個歷史修補版本。
>
> 開發版清單已允許 Zotero 11，尚待 11.0.1 實機驗證。已發布的外掛與官方工作流程仍需 Zotero 10 或更早版本。

### 後端類型

| 後端類型 | 推薦度 | 適用情境 | 設定方式 |
| --- | --- | --- | --- |
| **內建 Agent** | 🥇 首選 | 在 Zotero 內連接 ChatGPT 方案或模型服務 API Key，無需安裝本機 CLI 即可用於對話與相容的工作流程 | `Zotero → 設定 → Zotero Agents` → **開啟內建 Agent 設定**（或後端管理員 → Built-in Agent） |
| **ACP** | 外部選項 | 透過 **38 個內建預設**（OpenCode、Codex、Claude Code、Gemini CLI、Hermes、Qwen Code、Copilot、Kilo、Cursor 等）直接連線本機 Agent CLI，可選用 `npx` 託管快取與隔離環境 | 後端管理員 → ACP → **從預設新增** |
| **Skill-Runner（Docker）** | 常駐外部選項 | 獨立於 Zotero 生命週期的常駐背景服務；支援區域網路共享 | 以 Docker Compose 部署，再於後端管理員填入 Base URL |
| **Skill-Runner（一鍵本機）** | 本機備援 | 隨 Zotero 啟停；關閉 Zotero 會終止執行中的任務 | 於設定中一鍵部署 |

> 內建 Agent 使用你的 ChatGPT 方案或模型服務 API Key，適用對應服務商的使用規則。另外兩種內建後端類型幾乎或完全無需設定：**Generic HTTP**（供 **MinerU** 等 HTTP API 工作流程使用，內建 `MinerU Official` 預設）與 **Pass-Through**（純本機操作，例如筆記匯出／匯入、Bundle 傳輸與標籤稽核）。

---

## 4 步快速上手

### 1️⃣ 安裝外掛

從 [Releases](https://github.com/leike0813/zotero-agents/releases) 下載 `.xpi` 檔案 → Zotero `工具` → `附加元件` → ⚙️ → `從檔案安裝附加元件…` → 重新啟動 Zotero。

### 2️⃣ 安裝官方工作流程套件

外掛本體是通用執行外殼，不硬編碼任何業務邏輯。安裝完成後，請立即安裝官方內容包：

- 在 Zotero 中對任意項目按右鍵 → `Zotero Agents` → **安裝官方工作流程套件**
- 或隨時在 `Zotero → 設定 → Zotero Agents` 中安裝／更新

官方套件獨立於外掛發行，透過 `stable` / `beta` / `dev` 三個發行頻道提供，外掛會在啟動時自動檢查套件更新。

### 3️⃣ 設定後端

**選項 A — 內建 Agent（推薦）**

開啟 `Zotero → 設定 → Zotero Agents` → **開啟內建 Agent 設定**（或 `工具 → 後端管理員 → Built-in Agent`）。選擇 **使用 ChatGPT 方案** 並完成瀏覽器登入與方案確認，或選擇 **使用 API Key**，選定服務並儲存 API Key。如有需要可新增模型，再為對話與 Skill Run 選擇預設模型，然後關閉設定。無需安裝本機 Agent CLI。

**選項 B — 連接外部 ACP Agent**

開啟 `工具` → `後端管理員` → **ACP** 分頁 → **從預設新增** → 選擇你的 Agent（例如 OpenCode、Codex、Claude Code、Gemini CLI 或 Kilo Code）→ 視需要勾選 `使用 npx` 或 `隔離環境` → **儲存**。

**選項 C — 設定 MinerU 將 PDF 轉為 Markdown（選用，建議）**

在 [mineru.net](https://mineru.net) 註冊取得 API Token → `工具` → `後端管理員` → **Generic HTTP** 分頁 → **從預設新增 Generic HTTP 設定檔** → 選擇 `MinerU Official` → 貼上你的 Token → **儲存**。

**選項 D — Docker Skill-Runner（適合持續背景執行）**

依照 [Docker 常駐部署指南](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment) 操作，接著在後端管理員的 **SkillRunner** 分頁填入該執行個體的 Base URL。

### 4️⃣ 開始首次對話並執行工作流程

從工具列或 `工具 → 開啟側邊欄` 開啟側邊欄，保持在 **對話** 通道，選取一篇文獻後向 **Zotero Agent** 提問，或直接詢問目前文獻庫。尚未設定可用模型時，點擊 **設定** 開啟內建 Agent 設定。

接著對論文（或其 Markdown 附件）按右鍵 → `Zotero Agents` → **文獻分析**。提交前在執行設定中確認後端與模型。未明確選擇後端時，支援內建 Agent 的工作流程會在存在可用模型時優先使用它；已儲存或明確選擇的外部後端仍可使用。沒有可用模型時，可從工作流程內進入設定，完成後返回，未儲存草稿會保留。執行完成後，該項目下會出現四份結構化筆記：**摘要**、**參考文獻**、**引文分析** 與 **文獻評分**。

> 完整新手入門演練：[快速開始指南](https://leike0813.github.io/zotero-agents/getting-started)。

---

## 核心工作流程

日常工作流程可直接從 Zotero 右鍵功能表或 Dashboard 觸發：

| 工作流程 | 功能說明 | 觸發方式 |
| --- | --- | --- |
| **文獻分析** ⭐ | 產出**摘要**、**參考文獻**、**引文分析**與**文獻評分**四份筆記；可串接標籤調節器 | 右鍵論文／`.md` → `文獻分析` |
| **文獻解說** | 以原文證據、行內引註與明確的不確定性標記支撐的多輪論文問答；可依需求儲存學習筆記 | 右鍵論文 → `文獻解說` |
| **文獻精讀** | 產出獨立的互動式 HTML 精讀文件，含章節解析、概念、引文與選用的文獻庫補充 | 右鍵論文 → `文獻精讀` |
| **文獻翻譯** | 具術語表控制與品質門檻的學術論文翻譯，同時保留原有結構 | 右鍵論文 → `文獻翻譯` |
| **文獻元資料修正** | 依識別碼與學術搜尋證據稽核並修復書目中繼資料 | 右鍵項目 → `文獻元資料修正` |
| **文獻搜尋與匯入** | 搜尋學術來源、由你審閱篩選候選，並將核准的論文匯入 Zotero | Dashboard → `文獻搜尋與匯入` |
| **標籤初始化工具／標籤調節器／標籤稽核器** | 建構受控標籤詞彙、逐項目推斷／規範標籤，並稽核全庫標籤合規性 | Dashboard／右鍵項目 |
| **主題規劃器與主題綜述** | 增量規劃文獻庫主題、執行三步綜述流程（準備 → 核心增強 → 定稿），並隨論文變動更新主題 | Dashboard → `主題規劃器`／`建立主題綜述` 或 `更新主題綜述` |
| **手稿文獻框架與研究資料包** | 產生 Introduction／Related Work 的 LaTeX 草稿，或匯出含報告、來源與證據的可攜式研究資料包 | Dashboard → `手稿文獻框架`／`匯出研究資料包` |
| **MinerU PDF 解析** | 將 PDF 附件轉為結構化 Markdown 與擷取出的圖片 | 右鍵 PDF → `MinerU` |
| **筆記與文獻 Bundle 傳輸** | 匯出／匯入可編輯的 Markdown 筆記，或透過 ZIP 在 Zotero 執行個體之間搬移完整父項目、附件、筆記與承載資料 | 右鍵項目／工作流程功能表 |

> **關於產生的筆記：**文獻分析筆記由與項目一同儲存的結構化承載資料轉譯而來。直接編輯筆記 HTML 不會更新底層承載資料——若要讓兩者保持同步，請使用 **匯出筆記** → 編輯 Markdown → **匯入筆記**。

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="摘要筆記" width="100%" /><br/><sub>Digest — 論文摘要</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="參考文獻筆記" width="100%" /><br/><sub>References — 參考書目</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="引文分析筆記" width="100%" /><br/><sub>Citation Analysis — 引文洞察</sub></td>
</tr>
</table>
</p>

---

## 推薦研究流程

從零散 PDF 到成體系的文獻綜述，建議依序執行以下步驟：

### 1. 建立受控標籤詞彙

先執行 **標籤初始化工具**，讓後續每次分析都能把論文對應到一致的分類體系：

```text
Dashboard → 標籤初始化工具 → 與 Agent 互動定義你的領域標籤詞彙
```

### 2. 匯入、清理與分析論文

**文獻分析**產出的結構化產物，是後續所有綜述功能的資料基礎：

```text
新增 PDF（或透過「文獻搜尋與匯入」批次探索）
  → 右鍵項目 → 文獻元資料修正（選用，清理中繼資料）
  → 右鍵 PDF → MinerU（PDF → Markdown，取得最佳擷取品質）
  → 右鍵論文 → 文獻分析
     ├── 摘要 + 參考文獻 + 引文分析 + 文獻評分
     └── 啟用時自動執行標籤調節器
```

### 3. 解析引文並建構引文圖譜

累積一批已分析論文後：

```text
Synthesis Workbench → 索引
  → 重新整理 Reference Sidecar 並執行 Advance Matching（引文去重）
  → 開啟審閱核准或駁回不確定的匹配，再套用決策
  → 開啟圖譜檢視引文網路、PageRank 與前沿分數
```

### 4. 規劃並綜述主題

把已分析的文獻整理成主題，並產生深度綜述報告：

```text
Dashboard → 主題規劃器（選用：將文獻庫聚類為規劃主題與主題圖關係）
  → Dashboard → 建立主題綜述（有新論文時改用「更新主題綜述」）
  → Agent 依序執行 準備 → 核心增強 → 定稿
  → 開啟 Synthesis Workbench → 主題→ Reader／Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="主題綜述 — 概覽頁面" width="640" />
</p>

### 5. 起草或打包研究產出

```text
選取已分析論文與主題
  → Dashboard → 手稿文獻框架 → 產生 Introduction 與 Related Work 的 LaTeX 草稿
  → 或執行「匯出研究資料包」→ 匯出含報告、中繼資料與原文證據的獨立資料包
```

### 更多情境

<details>
<summary><b>對單篇論文深入追問 — 文獻解說</b></summary>

右鍵論文 → `文獻解說`。側邊欄會開啟互動工作階段，回答均以原始證據為依據，並明確標示不確定性。完成後可請 Agent 將整個工作階段儲存為學習筆記。

</details>

<details>
<summary><b>以即時文獻庫上下文自由對話 — ACP Chat</b></summary>

選取一或多個項目 → 開啟側邊欄 **ACP Chat** 分頁 → 選擇任一已設定的 ACP 後端與模型 → 跨所選項目或整個文獻庫提問。Host Bridge 會自動提供結構化上下文。

</details>

<details>
<summary><b>跨論文與主題的語意與混合搜尋 — 向量搜尋</b></summary>

在 `設定 → Zotero Agents` 設定 Embedding 提供者（6 種協定、13 個預設，涵蓋 OpenAI 相容服務與本機 Qwen3 模型）→ 開啟 `Synthesis Workbench → 向量搜尋` → 建構向量索引，並以語意搜尋論文或主題章節。

</details>

<details>
<summary><b>整理分類並稽核標籤合規性</b></summary>

使用 **文獻集收集器** 依分類的語意範圍匹配文獻庫論文並經人工審閱；隨時執行 **標籤稽核器** 檢查全庫詞彙合規性，且不會修改中繼資料。

</details>

---

## 官方完整工作流程清單

<details>
<summary>展開全部 21 個官方工作流程 + 除錯探針</summary>

採用 Skill-Runner 契約的工作流程可在 **內建 Agent、ACP 或 Skill-Runner 後端**上執行——提交前請先在執行設定中選擇後端、模型與模式。下表的「後端」欄列出各工作流程的外部選項。

### 文獻處理

| 工作流程 | 後端 | 說明 |
| --- | --- | --- |
| **文獻分析** ⭐ | `ACP / Skill-Runner` | 產生摘要、參考文獻、引文分析與文獻評分筆記；可選串接標籤調節器 |
| **文獻解說** | `ACP / Skill-Runner` | 具狀態的多輪問答，含證據驗證與學習筆記產生 |
| **文獻精讀** | `ACP / Skill-Runner` | 產出獨立的互動式 HTML 精讀文件，含概念、引文與選用的文獻庫補充 |
| **文獻翻譯** | `ACP / Skill-Runner` | 具術語表管理與結構保留的學術文獻翻譯 |
| **文獻元資料修正** | `ACP / Skill-Runner` | 依識別碼與學術搜尋證據稽核並修復書目中繼資料 |
| **文獻搜尋與匯入** | `ACP / Skill-Runner` | 搜尋學術來源、審閱候選、深入研究核准的論文並匯入 Zotero |
| **MinerU** | `Generic HTTP` | 將 PDF 附件轉為結構化 Markdown 與圖片產物 |

### 綜述與寫作

| 工作流程 | 後端 | 說明 |
| --- | --- | --- |
| **主題規劃器** | `ACP / Skill-Runner` | 將文獻庫文獻增量整理為規劃主題與主題圖關係 |
| **建立主題綜述** | `ACP / Skill-Runner` | 三步流程（準備 → 核心增強 → 定稿），建立結構化的主題綜述 |
| **更新主題綜述** | `ACP / Skill-Runner` | 依目前範圍與文獻庫變動，增量更新既有的主題綜述 |
| **手稿文獻框架** | `ACP / Skill-Runner` | 依所選主題與證據互動產生 Introduction 與 Related Work 的 LaTeX 草稿 |
| **匯出研究資料包** | `ACP / Skill-Runner` | 將主題報告、中繼資料、核心來源與分析承載資料組裝為可攜式研究資料包 |

### 整理與工具

| 工作流程 | 後端 | 說明 |
| --- | --- | --- |
| **標籤初始化工具** | `ACP / Skill-Runner` | 依文獻庫證據互動建立受控標籤詞彙 |
| **標籤調節器** | `ACP / Skill-Runner` | 依受控詞彙規範既有標籤，並提出新標籤供審閱 |
| **標籤稽核器** | `Pass-Through` | 在不修改中繼資料的前提下，稽核文獻庫標籤與受控詞彙的合規性 |
| **文獻集收集器** | `ACP / Skill-Runner` | 找出符合分類語意的文獻庫論文，並將核准的匹配加入該分類 |
| **新增摘要代表圖片** | `Pass-Through` | 從已分析文獻中挑選圖片，附加為摘要的代表圖 |
| **匯出筆記** | `Pass-Through` | 將產生的 Zotero 分析筆記匯出為可編輯的外部 Markdown 檔案 |
| **匯入筆記** | `Pass-Through` | 匯入編輯後的外部分析檔案，並更新對應的產生筆記 |
| **匯出文獻 Bundle** | `Pass-Through` | 將所選父項目、分類或整庫連同子項目圖與承載資料匯出為單一可攜式 ZIP |
| **匯入文獻 Bundle** | `Pass-Through` | 驗證文獻 Bundle ZIP，並將其項目、附件與筆記調和匯入目標文獻庫 |

### 診斷

| 工作流程 | 後端 | 說明 |
| --- | --- | --- |
| **Debug Probe** | 多種 | 一組診斷探針，用於驗證序列交接、套用契約、互動選項、Host Queue 與 Host Bridge 連線能力 |

</details>

---

## 文獻綜述工作台

核心工作流程幫你分析單篇論文；**Synthesis Workbench（文獻綜述工作台）** 則把這些產出組織成持續存在、可查詢的知識層。

底層由直接內嵌於通用 XPI、涵蓋七個平台的 **Rust 原生 Sidecar** 承接。參考文獻掃描、圖譜重建、向量索引與 WebDAV 同步等繁重操作，會在 Zotero UI 執行緒之外以持久化的 **Public Maintenance Operation** 執行，具備明確的進度、取消、重試與復原控制。重新啟動後，待處理的工作會等待你明確繼續，而不是盲目重放外部副作用。

工作台以完整工作區分頁開啟，包含 **8 個導覽介面** 以及 **Topic Reader**：

| 介面 | 功能 |
| --- | --- |
| **首頁** | 文獻庫概覽：洞察卡片、同步與維護狀態、審閱摘要與作用中的主題 |
| **主題** | 跨圖譜、格狀與清單檢視的主題管理（建立／更新／瀏覽／搜尋） |
| **概念** | 四層概念知識庫（概念／義項／別名／關係），可疊加於主題圖與閱讀器 |
| **圖譜** | 引文圖譜視覺化（力導向／放射／連通元件佈局），支援主題篩選、中心性／前沿指標與獨立 HTML 匯出 |
| **索引** | 規範參考文獻索引：論文登錄、引文繫結、全域搜尋、合併／去重／重導向 |
| **向量搜尋** | 選用的語意與混合檢索，涵蓋論文與主題章節，由可設定的 Embedding 連線支援（6 種協定、13 個預設，含本機 Qwen3 模型） |
| **標籤** | 受控標籤詞彙管理與 AI 標籤提案審核（提升／捨棄） |
| **審閱** | 引文匹配、概念提案與主題圖關係的統一審閱佇列（接受／駁回／批次套用） |

開啟任一主題即進入 **Topic Reader**，提供 8 個結構化區段（*概覽*、*分類體系*、*論點*、*比較*、*未來方向*、*涵蓋範圍*、*參考文獻*、*報告*）、**Topic Slides** 簡報模式，以及可分享到 Zotero 之外的**獨立 HTML／Slides 匯出**。

工作台也包含 **WebDAV 持久化 Bundle 同步**，在各裝置間交換具確定性的結構化資產（標籤詞彙、主題綜述、概念知識庫、已核准繫結），而不複製執行中的 SQLite 資料庫。

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Synthesis 工作台首頁" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="引文圖譜" width="100%" /></td>
</tr>
</table>

---

## Assistant 工作區與側邊欄

不必離開 Zotero，即可透過三種整合的互動模式與 Agent 協作，配備**可依後端分組搜尋的模型選擇器（各後端可設我的最愛）**、**靜默執行模式**、可收合狀態標頭，以及結構化的寫入權限審批：

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — 圍繞即時文獻庫上下文的持續對話</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — 端到端執行本機 Agent 工作流程，含轉寫與審批</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — 監控並與託管的 Skill-Runner 執行互動</sub></td>
</tr>
</table>

---

## Host Bridge、MCP 與外部 Agent

Zotero 啟動時，外掛會架起本機 **Host Bridge** 服務，讓外部 Agent（Codex、OpenCode、Claude Code、Hermes、自訂腳本或自動化 Runner）能安全地讀取你的文獻庫、查詢 Synthesis 索引並觸發工作流程。

| 能力 | 說明 |
| --- | --- |
| **文獻庫與全文存取** | 讀取項目、筆記、附件、標籤、分類、詞法搜尋與授權的全文取得 |
| **工作流程與佇列控制** | 透過原生 Host Queue 探索、驗證、觸發並監控 Zotero 工作流程 |
| **Synthesis 查詢** | 查詢引文圖譜、規範參考文獻、概念、主題、標籤與詞法／語意證據 |
| **MCP Server** | 內建 MCP 伺服器，將 **100 項公開能力**映射為供 ACP 與 MCP 用戶端使用的結構化工具 |
| **原生 CLI（`zotero-bridge`）** | **146 個子命令**，以預先建置的 Rust 二進位檔發行於 7 個平台（`win32-x64`、`darwin-x64`、`darwin-arm64`、`linux-x86`、`linux-x64`、`linux-arm`、`linux-arm64`） |
| **本機安全** | Token 驗證 + Zotero 端寫入審批 + 範圍化控制代碼；你的文獻庫始終留在本機 |

```mermaid
graph TD
    Agent([外部 Agent <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP（Token + 審批）"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero 主機程序]
        HB --> API[文獻庫與佇列 API <br/> 項目 / 筆記 / 附件 / 工作流程]
        HB --> Synth[Synthesis 原生 Sidecar <br/> 圖譜 / 參考文獻 / 概念 / 主題 / 搜尋]
        HB --> MCP[MCP Server <br/> 100 項映射的公開能力]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### 三層 Agent 對外介面

Host Bridge 發佈分層的 Skill 架構，讓外部 Agent 能依你想要的自主程度精確接入：

| 層級 | 發布面 | 職責 |
| --- | --- | --- |
| **Minimum（機制層）** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | 原生 `zotero-bridge` CLI 與離線機器可讀命令契約（`surface describe` / `surface search`） |
| **Generic（任務層）** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | 內建於 XPI 的六個任務 Skill（`library-agent` 協調器 + `query`、`acquisition`、`analysis`、`synthesis`、`curation`） |
| **Hosted（常駐層）** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | 常駐 Hermes 設定檔，具本機快取／日誌、監看執行、通知與排程維護 |

---

## 可插拔工作流程引擎

外掛本體是一個**通用執行外殼**——所有領域工作流程都以外部套件形式發行：

- **解耦內容套件**：不需等待外掛發行，即可透過 `stable`、`beta` 與 `dev` 頻道安裝與更新官方工作流程
- **宣告式 Manifest 與 Hook**：在 `workflow.json` + 輕量 JS 模組中定義中繼資料、參數、`validateSelection` 規則，以及 `preflight`、`buildRequest`、`applyResult` 等 Hook
- **序列編排**：串接多個 Skill，支援檔案交接、工作區隔離與復原
- **多後端路由**：同一套 Skill-Runner 契約工作流程可執行於內建 Agent、ACP 或 Skill-Runner，並相容 Generic HTTP 與 Pass-Through 工作流程
- **11 種語言在地化**：內建 UI 與官方工作流程套件支援 `en-US`、`zh-CN`、`zh-TW`、`fr-FR`、`ja-JP`、`de`、`es-ES`、`pt-BR`、`ko-KR`、`it-IT` 與 `ru-RU`

> 自訂工作流程指南：[自訂工作流程文件](https://leike0813.github.io/zotero-agents/workflows/custom/)。

---

## 內建 Markdown 閱讀器

在 Zotero 中**雙擊任意 `.md` 附件**，即可直接在 Zotero 內閱讀，無需切換到外部編輯器。

| 功能 | 說明 |
| --- | --- |
| **大綱導覽** | 將標題階層（`h1`–`h4`）解析為可點擊的左側邊欄大綱 |
| **全文搜尋** | 關鍵字搜尋並高亮匹配處 |
| **數學公式** | 以 KaTeX 呈現行內與區塊 LaTeX 公式 |
| **程式碼高亮** | `highlight.js` 支援主流語言的語法高亮 |
| **閱讀控制** | 字級可調（`12px`–`24px`），並可切換窄版（`860px`）／寬版（`1160px`） |
| **快速操作** | 複製 Markdown 原始碼或檔案路徑，或以系統預設應用程式開啟 |
| **自動主題** | 自動跟隨 Zotero 的淺色與深色主題 |

以 `markdown-it` 轉譯並進行 HTML 淨化。若偏好外部編輯器，可隨時在設定中停用內建閱讀器，回復為作業系統預設開啟方式。

<p align="center">
  <img src="assets/markdown-reader.png" alt="內建 Markdown 閱讀器" width="640" />
</p>

---

## AI 引擎與費用

Zotero Agents 不會把你綁定在任何模型供應商上。你可以在 Zotero 內用內建 Agent 連接 ChatGPT 方案或模型服務 API Key，也可以透過外部後端接上自己的 Agent 訂閱、Coding Plan、免費額度或 API Key——**沒有中間商，也不加價 Token**。後端管理員內建 **38 個 ACP 預設**，涵蓋主流 Coding Agent 與 CLI。

### 擔心 Token 費用嗎？

每個官方 Skill 都以結構化契約與驗證門檻設計，**較小的模型甚至本機部署的模型也能產出可靠結果**。日常論文處理不需要最昂貴的前沿模型。

### 費用參考

| 方案 | 費用 | 說明 |
| --- | --- | --- |
| **Kilo Code Auto Free** | 免費 | 內建 Auto Free 模式，會將每次請求路由到可用的免費模型，無需 API Key |
| **OpenCode Zen / OpenRouter Free** | 免費 | 內建 OpenCode Zen 免費模型，或透過 OpenRouter 使用免費層模型（限速、零費用） |
| **DeepSeek V4 Flash** | 約 ￥2／篇 | 按用量計費；單篇完整的文獻分析執行成本低於 ￥2 |
| **Coding Plan** | 每月固定價 | 按用量計價的 Coding Plan（如百煉、智譜），透過 Coding Agent 呼叫可讓批次處理更便宜 |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | 每月 $10（首月 $5） | 充裕的 DeepSeek V4 Flash 額度；透過[此連結](https://opencode.ai/go?ref=SZDFT9GZKW)訂閱，你和作者各獲 $5 抵扣 |

### 免費額度限制

| 限制 | 實際情況 |
| --- | --- |
| **限速** | 依供應商負載約降至每分鐘 5–20 次請求；批次執行會相應變慢 |
| **併發** | 通常僅限單一併發請求；同時執行多個工作流程可能排隊或失敗 |
| **模型可用性** | 免費池在尖峰時段可能耗盡（`model unavailable` / `capacity exceeded`） |
| **模型輪替** | 供應商可能未經通知即輪替底層模型，導致不同批次品質有差異 |
| **無 SLA** | 免費端點不提供可用性保證 |

> 若需要可靠的批次處理，低成本付費方案（OpenCode Go 或 Coding Plan）省下的時間通常早已回本。

### 熱門引擎比較

| 引擎 | 適合情境 | 費用 | 推薦度 |
| --- | --- | --- | --- |
| **Codex** | 速度與分析品質兼具，並支援思考串流顯示 | 免費層（受限）／付費 | ⭐⭐⭐ 首選 |
| **Kilo Code** | 內建 Auto Free 模式與 XDG 隔離設定；也支援付費 API Key | **免費**（Auto Free）／付費 | ⭐⭐⭐ 最佳免費選項 |
| **OpenCode** | 搭配 Qwen3.5-Plus / Kimi-K2.5 / GLM-5 處理文獻表現出色；支援 Zen 免費層、OpenRouter 與 [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | 免費（Zen／OpenRouter）或低成本（Go） | ⭐⭐⭐ 強烈推薦 |
| **Qwen Code** | 阿里生態使用者，搭配百煉 Coding Plan | 依方案而定 | ⭐⭐ 選用 |
| **Gemini CLI** | 輕量或探索性任務 | 提供免費層 | ⭐ 一般 |
| **Claude Code** | 指令遵循度高，但大批次較慢且成本較高 | 付費 | 視需要 |

> 全部 38 個預設請見 [ACP 後端設定](https://leike0813.github.io/zotero-agents/backends/acp)，託管引擎設定請見 [Skill-Runner 引擎系統](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system)。

---

## 架構概覽

<details>
<summary>展開架構圖</summary>

```mermaid
flowchart TD
    Trigger([使用者／外部觸發：功能表 · Dashboard · 側邊欄 · Host Bridge]) --> Context[選取上下文]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[工作流程引擎]

    subgraph Metadata [解耦內容套件]
        Manifest[workflow.json + Hook 腳本]
        Config[後端路由：內建 Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Provider 登錄] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[解析 Provider]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(任務佇列 <br/> FIFO + 併發控制)]

    Queue --> RunType{執行類型}
    RunType -->|Single| Single[Single Run]
    RunType -->|Sequence| Seq[Sequence Run]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult Hook]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero 主機處理器 <br/> 筆記 · 標籤 · 附件 · 項目]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis Sidecar <br/> SQLite · 引文圖譜 · 主題 · 向量索引]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**設計原則：** Zotero 文獻庫仍是文獻庫事實的唯一來源；工作流程套件宣告領域邏輯；外掛負責編排執行與審批；內建 Rust Sidecar 負責 Synthesis 持久化與繁重運算。

</details>

---

## 目前範圍與注意事項

| 領域 | 目前狀態 |
| --- | --- |
| **Zotero 平台矩陣** | 阻斷性實機 CI 涵蓋 Windows x64 與 Linux x64 上的 Zotero 7.0.32、9.0.6 與 10.0.1；macOS Intel／Apple Silicon 的 Zotero 10 以正式 XPI smoke 檢查作為非阻斷證據 |
| **向量檢索（選用）** | Embedding 設定（6 種協定、13 個預設）、本機向量索引與混合搜尋均已實作，未設定前維持停用；實際供應商基準與大型文獻庫冷磁碟延遲剖析仍在蒐集中 |
| **WebDAV 同步** | 交換具確定性的持久化資產，不複製執行中的 SQLite 檔案；建議以手動同步為主，並定期備份 `<Zotero Data>/zotero-agents/` |
| **超大型文獻庫** | Rust Sidecar 卸載繁重運算以維持 UI 回應性，萬件以上規模的正式基準調校仍在持續進行 |

> 發現錯誤或邊界情況嗎？歡迎在 [GitHub Issues](https://github.com/leike0813/zotero-agents/issues) 提出。

---

## 開發者文件

<details>
<summary>展開本機開發指南與文件索引</summary>

### 環境需求

- **Node.js ≥ 24**（`package.json` `engines.node`）
- **Rust 工具鏈**（在本機建置 Synthesis Sidecar、`zotero-bridge` CLI 或 Windows ACP WebSocket Bridge 時需要）
- 在 `.env` 中設定的本機 Zotero 安裝（用於實機開發與 Zotero E2E 測試）

### 常用指令

```bash
npm install               # 安裝工作區相依套件
npm start                 # 開發伺服器：監看 + 自動管理 Mock Skill-Runner + 啟動 Zotero
npm run start:direct      # 直接以已建置外掛啟動 Zotero（不監看、不啟動 Mock）
npm run harness:ui        # 唯讀瀏覽器 UI Harness（http://127.0.0.1:5177，無需 Zotero）
npm run lint:check        # Prettier + ESLint 檢查
npm run test:node         # 分片執行 Node 單元與契約測試（快速本機迴圈）
npm run test:lite         # 真實 Zotero lite 迴歸（core / ui / workflow）
npm run test:full         # 完整 Zotero 迴歸 + System E2E
npm test                  # 完整例行門檻（治理 + native stage1 + Node + Rust + Zotero full/E2E）
npm run build             # 新鮮度檢查 + 說明文件 + 外掛/XPI 建置 + 型別檢查
```

完整的指令群組目錄請見 [package.json](package.json) 中的 `scriptComments`（維護者指令在前，Agent／內部腳本在後）。

### 文件索引

| 文件 | 說明 |
| --- | --- |
| [架構流程](docs/architecture-flow.md) | 端到端執行管線總覽 |
| [開發指南](docs/dev_guide.md) | 核心模組、設定模型與執行鏈路 |
| [工作流程元件](docs/components/workflows.md) | Manifest 結構、Hook、`validateSelection`、執行語意 |
| [Provider 元件](docs/components/providers.md) | Provider 契約與請求類型 |
| [ACP 後端預設](docs/components/acp-backend-presets.md) | 38 個 ACP 預設、託管 `npx` 快取與隔離規則 |
| [Host Bridge CLI 手冊](docs/host-bridge-cli.md) | 連線、指令、控制代碼、審批與協定 |
| [Host Bridge Agent 介面](docs/components/host-bridge-agent-surfaces.md) | 三層 Agent 對外架構與治理 |
| [Synthesis 層](docs/synthesis-layer/README.md) | Rust 原生 Sidecar、領域模型、引文圖譜、概念、向量檢索、WebDAV |
| [測試框架](docs/testing-framework.md) | 雙執行環境測試套件、Node 分片、深度壓力探針、CI 門檻 |
| [Zotero E2E 指南](docs/dev/zotero-e2e.md) | 實機 E2E 設定、壓力測試與原生當機診斷 |

</details>

---

## 使用者文件

完整使用者手冊託管於 [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/)（提供 9 種語言）。

內容涵蓋安裝、官方內容包、內建 Agent／ACP／Skill-Runner／Generic HTTP 後端設定、後端管理員、所有官方工作流程、Dashboard、Assistant 側邊欄、Synthesis 文獻綜述工作台、向量搜尋、WebDAV 同步、Host Bridge／MCP／Hermes Librarian、設定，以及自訂工作流程開發。

---

## 授權條款

[AGPL-3.0-or-later](LICENSE)

## 致謝

- 基於 [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) 建置
- 使用 [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- 受益於 [@windingwind](https://github.com/windingwind) 的 Zotero 外掛生態支援
