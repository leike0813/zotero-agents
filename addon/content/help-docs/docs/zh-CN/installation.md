# 安装指南

## 系统要求

- **Zotero**：7.0 至 10.x
- **平台**：Windows 10+、macOS 12+、Linux（x86_64 / x86 / ARM64 / ARM）

> **关于 Zotero 版本**：本插件支持 Zotero 7、9 和 10。Windows 与 Linux 固定验证代表版本 7.0.32、9.0.6 和 10.0.1。macOS 上的 Zotero 10 当前只有非阻塞的正式 XPI smoke 证据，不代表覆盖所有历史 patch 版本。
>
> 开发版清单已允许 Zotero 11，11.0.1 实机验收尚未完成。已发布的插件和官方工作流仍要求 Zotero 10 或更早版本。

## 安装插件

### 从 GitHub/Gitee Release 安装（推荐）

1. 访问 [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) 或 [Gitee Releases 镜像](https://gitee.com/leike0813/zotero-agents/releases)
2. 下载最新的 `.xpi` 文件
3. 在 Zotero 中，打开 **工具 → 附加组件**
4. 点击齿轮图标，选择 **从文件安装附加组件...**
5. 选择下载的 `.xpi` 文件

### 通过 Zotero 插件市场安装

如果您已安装 [Zotero 插件市场](https://github.com/syt2/zotero-addons) 插件，可以直接在市场中搜索并安装 Zotero Agents：

1. 点击 Zotero 工具栏中的 <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> 图标打开插件市场
2. 搜索 **Zotero Agents**
3. 点击安装即可

### 从源码构建

从源码构建需要 Node.js 24 或更高版本。请按所用版本的[构建准备说明](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md)核对原生组件和官方工作流内容，再生成 XPI。

## 安装官方 Workflow 包

插件安装后**不含任何业务逻辑**，所有 Workflow 均通过独立的官方 Workflow 包提供。

### 方法一：菜单安装（推荐）

1. 重启 Zotero 后，在任意条目上右键 → **Zotero Agents** → **📦 安装官方 Workflow 包**
2. 插件自动从 GitHub / Gitee 下载最新的官方包
3. 安装完成后弹出成功提示，Dashboard 中即可看到所有官方 Workflow

### 方法二：偏好设置中安装

1. 打开 **Zotero → 设置 → Zotero Agents**
2. 在**官方 Workflow 包**区域选择频道，点击**检查更新**。
3. 核对可用包的版本，再点击**安装**或**更新**。

### 更新机制

- 插件启动时自动检测官方包是否有新版本
- 有新版本时弹出更新确认对话框
- 更新后自动重新加载 Workflow 列表

官方 Workflow 包仓库：[GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Gitee 镜像](https://gitee.com/leike0813/zotero-agents-workflows)

插件和官方工作流包分别编号。正式版用户先选 `stable`，测试对应频道时再选 `beta` 或 `dev`。在 Zotero Agents 设置中可查看已安装的内容包版本和频道。若提示不兼容，请按界面给出的原因核对所需的 Zotero 和插件版本，再检查更新。升级后若发现旧版文献分析产物，可到 [Dashboard](#doc/dashboard) 审阅个人文献库中的迁移候选。

## 验证安装

1. 重启 Zotero
2. 在 Zotero 工具栏中应该能看到 **Zotero Agents** 图标
3. 右键任意条目，菜单中应出现 **Zotero Agents** 子菜单（内含可用的 Workflow）

如果右键菜单中只有一个 **📦 安装官方 Workflow 包** 选项，说明官方包尚未安装——按照上方的指引安装即可。安装成功后，前往 [快速开始](#doc/getting-started) 配置后端并运行你的第一个 Workflow。
