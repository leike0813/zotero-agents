# Home 仪表板

Home 是打开 Synthesis Workbench 时首先看到的页面。它汇总文献库覆盖情况、同步与语义检索服务、待审核工作以及热门主题。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Home 仪表板" title="Synthesis Home 仪表板" loading="lazy" /><figcaption>Synthesis Home 仪表板</figcaption></figure>

## 库洞察卡片

页面顶部显示一系列统计卡片，展示当前 Synthesis 系统的运行状态：

| 指标 | 说明 |
|------|------|
| **已注册论文** | 已纳入 Canonical Reference Index 的论文总数 |
| **主题数** | 已创建的 Topic 综合数量 |
| **图谱节点** | 引文图谱中的节点总数（库内论文 + 外部引用） |
| **图谱边** | 引文图谱中的引用关系总数 |
| **同步状态** | WebDAV 同步当前的队列状态 |

这些指标帮助您快速了解文献库的结构化程度和综合进度。

## 同步与检索

Home 为 WebDAV 同步和语义检索分别提供一张卡片。

### WebDAV 同步

同步卡片显示当前队列状态，例如 Ready、Queued、Syncing、Paused、Disabled、存在未处理冲突或失败。**Ready** 表示当前未发现待处理的同步工作，并不证明某次同步已经成功。

可用按钮来自服务器当前返回的 `allowedActions`。已配置且未暂停的队列通常会提供 **WebDAV Sync now**、**Pause WebDAV** 和 **Resume WebDAV**，失败后还会提供 **Retry WebDAV**。资产发生冲突时，通过 **Resolve conflicts** 查看受影响资产；各冲突选项在实际界面中的条件和影响见 [WebDAV 同步冲突处理](#doc/synthesis%2Fwebdav-sync#conflict-handling)。

自动同步和自动重试默认关闭。自动同步在规范写入后使用五秒尾随防抖；自动重试依次等待 60 秒、5 分钟、15 分钟和 30 分钟，重启后不会恢复定时器。

### 语义检索

**语义检索** 卡片显示向量检索是否启用、是否已发布索引、当前活动与待应用的模型/维度身份、发布状态、来源组进度以及覆盖缺口和失败数量。点击卡片中的设置入口可打开 **Zotero → 设置 → Zotero Agents → 向量检索**。完整的配置、构建和查询步骤见 [向量搜索](#doc/synthesis%2Findex-and-citation#vector-search)。

## Review Items 面板

Home 页面可显示 Review 待审核项的快速预览：

| 审核类别 | 说明 |
|---------|------|
| **引用匹配** | 待审核的引用-条目绑定提案 |
| **概念** | 待审核的概念、义项、别名建议 |
| **主题图关系** | 待审核的主题间关系 |
| **标签建议** | AI 建议的待审批标签 |

每个类别显示待处理数量徽章，点击跳转到 [审核中心](#doc/synthesis%2Freview) 对应子标签页。

## 热门主题

页面下方展示热门主题卡片列表，按关联论文数量排序。每张卡片包含：

- **主题名称** — 点击可进入该主题的详情页面
- **论文数量** — 该主题涵盖的论文数
- **摘要预览** — 主题描述摘要
- **操作按钮** — 打开主题、更新主题

当有多个活跃主题时，可通过"查看全部"链接进入 Topics 页面浏览完整列表。

## 下一步

- [WebDAV 同步](#doc/synthesis%2Fwebdav-sync) — 配置 Synthesis 数据的跨设备同步
- [审核中心](#doc/synthesis%2Freview) — 处理引用匹配、概念和主题图的审核项
- [索引与引文图谱](#doc/synthesis%2Findex-and-citation) — 管理 Canonical Reference Index
