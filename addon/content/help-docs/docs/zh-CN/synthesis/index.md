# Synthesis Workbench 概览

Synthesis Workbench（综合工作台）是 Zotero Agents 提供的深度文献分析平台。它将您的文献库转化为结构化的知识网络，支持主题综合、引文分析、概念管理和受控词表管理。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench 首页" title="Synthesis Workbench 首页" loading="lazy" /><figcaption>Synthesis Workbench 首页</figcaption></figure>

## 打开方式

1. 通过 **工具栏按钮** 或 **菜单** 打开 Dashboard / Synthesis Workspace
2. 在 Workspace Tab 中切换到 **Synthesis** 视图

## 所有 Surface（页面）

Synthesis Workbench 包含八个导航 Surface：

| Surface | 功能 | 文档 |
|---------|------|------|
| **Home** | 文献库概览仪表板：库洞察、同步与语义检索服务、热门主题卡片列表 | [详情](#doc/synthesis%2Fhome) |
| **Topics** | 主题列表和管理：3 种视图模式（图/网格/列表）、创建和更新主题、主题检索和排序 | [详情](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | 概念知识库管理：概念/义项/别名/关系四层结构，可叠加到主题图和阅读器 | [详情](#doc/synthesis%2Fconcepts) |
| **Graph** | 引文图谱可视化（力导向/径向/组件 3 种布局），支持按主题过滤、节点/边交互 | [详情](#doc/synthesis%2Findex-and-citation) |
| **Index** | Canonical Reference 索引：论文注册表视图（论文列表 + 引用行 + 绑定状态）、规范参考视图（搜索/合并/重定向/去重） | [详情](#doc/synthesis%2Findex-and-citation) |
| **向量搜索** | 语义检索：搜索论文和 Topic 小节、查看已发布索引内容并维护索引 | [详情](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | 受控标签词表管理 + 自动打标建议审批 | [详情](#doc/synthesis%2Ftags) |
| **Review** | 审核中心：引用匹配、概念和主题图关系提案 | [详情](#doc/synthesis%2Freview) |

Reader 是从 Topics 打开的 Topic Detail 表面，包含 Overview、Taxonomy、Claims、Compare、Future Directions、Coverage、References 和 Report。

## 核心概念

### 持久化状态

Zotero 文献库仍是条目、元数据、标签、分类、笔记、附件和原生关系的权威来源。Synthesis 将派生索引和审核状态保存在 SQLite 侧车数据库中，并将已应用的 Topic 内容保存为带版本信息的目录。

**持久化根目录：** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # 当前 Synthesis SQLite 数据库
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # 已应用 Topic 的权威内容
│       ├── sidecar/**                        # 旧版、迁移、同步或调试文件
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` 保存 Synthesis 产物侧车行、规范引用与绑定、图谱缓存、审核决定及其他派生运行状态。有效的 `data/synthesis/topics/<topicPathId>/current` 树是该 Topic 已应用内容的唯一运行时权威。若某棵 `current` 树无效，只会使对应 Topic 不可用，其他 Topic 仍可独立处理。

`data/synthesis/sidecar/` 下的文件用于旧版迁移、显式导出、同步暂存或诊断，不是 Workbench 的常规读写存储。WebDAV 交换持久资产，不复制正在使用的 SQLite 数据库。

完整备份时，先退出 Zotero，再复制 Zotero 数据目录，保留其中的 `zotero-agents` 文件夹、数据库和 Topic 文件。通过链接添加、存放在数据目录之外的附件需要另行备份。

### Reference Sidecar（参考文献侧车）

Reference Sidecar 是每篇论文附属产物的索引。当 workflow 处理一篇文献并生成摘要、参考文献列表和引文分析后，这些产物以结构化注释（Zotero Note）的形式挂载在论文条目下。Sidecar 系统会扫描这些 notes，将产物状态（完整/部分/缺失）记录到索引中。

**Sidecar 扫描周期：** Sidecar 在以下时机被触发扫描：

- Workflow 执行完成并写入产物后
- 显式触发 Sidecar 刷新操作
- 系统启动时检测到 Sidecar 过期

**产物类型：**

| 产物 | 说明 |
|------|------|
| `digest` | 文献摘要（Markdown） |
| `references` | 参考文献列表（JSON） |
| `citation_analysis` | 引文分析报告（JSON） |

Sidecar 数据是 Canonical Reference Index 的基础输入。系统从 references 产物中提取引用记录，建立规范引用，再尝试与库内条目匹配绑定。

### 数据流

```
Zotero 文献库
    │
    ├──→ Workflow 执行（文献分析/深度阅读）
    │         │
    │         ↓
    │   产物 Notes（摘要/参考文献/引文分析）
    │         │
    │         ↓
    │   Reference Sidecar 扫描
    │         │
    │         ↓
    │   state/synthesis.db
    │         ├──→ Canonical Reference Index 与绑定
    │         ├──→ 引文图谱投影与审核状态
    │         └──→ 概念、主题图谱与标签投影
    │
    ├──→ Topic 应用
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics 与 Reader
    │
    ├──→ Vector Search 索引（源自选定的论文与 Topic 内容）
    │
    └──→ WebDAV 持久交换 ←→ 远程 WebDAV 集合
```

## 前提条件

打开工作台即可查看当前文献库。运行主题综合等工作流时，先安装[官方工作流包](#doc/installation)，再到该工作流的设置中选择兼容的后端。向量搜索单独使用嵌入服务连接和检索索引。

## 下一步

- [Home 仪表板](#doc/synthesis%2Fhome) — 查看库概览和同步状态
- [向量搜索](#doc/synthesis%2Findex-and-citation#vector-search) — 配置嵌入服务、构建索引并运行语义搜索
- [偏好设置](#doc/preferences#vector-retrieval) — 设置 向量检索 连接和索引来源
- [Tags 管理](#doc/synthesis%2Ftags) — 管理受控标签词表
- [索引与引文图谱](#doc/synthesis%2Findex-and-citation) — 了解引用索引和引文网络
- [创建 Topic 综合](#doc/synthesis%2Ftopic-synthesis) — 创建主题分析
- [审核中心](#doc/synthesis%2Freview) — 审核引用匹配、概念和主题图提案
- [概念知识库](#doc/synthesis%2Fconcepts) — 管理核心概念
- [WebDAV 同步](#doc/synthesis%2Fwebdav-sync) — 配置持久数据同步
