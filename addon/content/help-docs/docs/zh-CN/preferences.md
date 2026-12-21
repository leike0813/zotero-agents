# 偏好设置

Zotero Agents 的设置位于 **Zotero → 设置 → Zotero Agents**（Windows/Linux）或 **Zotero → 偏好设置 → Zotero Agents**（macOS）。

## Workflow 设置

### Workflow 目录

- **路径**：自定义 Workflow 的存放目录
- **默认位置**：`<Zotero Data>/zotero-agents/data/workflows`
- **扫描 Workflow**：点击按钮重新扫描目录，加载所有 Workflow

### Skill 目录

- **路径**：自定义 Skill 包存放目录
- **扫描**：点击按钮扫描目录加载 Skills

### 官方 Workflow 包

官方 Workflow 通过独立的 Content Package 发布，与插件本体解耦。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Workflow 设置页面" title="Workflow 设置页面" loading="lazy" /><figcaption>Workflow 设置页面</figcaption></figure>

| 设置项 | 类型 | 说明 |
|-------|------|------|
| **安装官方 Workflow 包** | button | 从 GitHub / Gitee 下载并安装最新官方包 |
| **检查更新** | button | 检测远程是否有新版本可用 |
| **状态** | text | 显示当前已安装的包版本和频道信息 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="官方 Workflow 包内容" title="官方 Workflow 包内容" loading="lazy" /><figcaption>官方 Workflow 包内容</figcaption></figure>

#### 更新频道

可以选择三种更新频道：

| 频道 | 说明 |
|------|------|
| **stable** | 稳定版（推荐） |
| **beta** | 测试版，包含即将发布的功能 |
| **dev** | 开发版，包含最新实验性变更 |

切换频道后点击 **检查更新** 可获取对应频道的最新包。

### 运行时设置

- **启用 Skill Run Feedback**：开启后 Skill 运行可写入 Markdown 反馈 sidecar，由 Dashboard Skill Feedback 面板采集

## Host Bridge

内嵌 HTTP 服务，供外部 AI 工具和 CLI 访问 Zotero 库。详见 [Host Bridge](#doc/backends%2Fhost-bridge)。

| 设置项 | 类型 | 说明 |
|-------|------|------|
| **启用 MCP Server** | boolean | 同时开放 MCP 协议接口 |
| **禁用写入审批** | boolean | 危险操作：绕过所有写入审批 |
| **启用 LAN 访问** | boolean | 开放局域网访问 |
| **固定端口** | boolean | 使用固定端口而非随机 |
| **端口号** | number | 固定端口值（默认 26570） |
| **LAN IP** | string | 手动指定通告 IP（留空自动探测） |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Host Bridge 设置页面" title="Host Bridge 设置页面" loading="lazy" /><figcaption>Host Bridge 设置页面</figcaption></figure>

操作按钮：

- **启动/显示端点**：启动服务并显示端点 URL
- **Rotate Token**：轮换会话 Token
- **创建/轮换 Master Token**：生成持久化 Token
- **复制 Master Token**：复制到剪贴板
- **复制远程 CLI Profile**：获取远程连接配置
- **安装 CLI**：一键安装 `zotero-bridge`。Linux 与 macOS 只会自动选择用户目录；若用户目录均未在 `PATH` 中，则安装到 `~/.local/bin`，并在页面显示将裸命令加入 shell profile 的指引。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Host Bridge 危险操作区展开状态" title="Host Bridge 危险操作区展开状态" loading="lazy" /><figcaption>Host Bridge 危险操作区展开状态</figcaption></figure>

## SkillRunner Local Backend

> ⚠️ 此模式仅适合完全不了解如何安装 Agent 工具、也不会使用 Docker 的用户。如果本机已有 ACP Agent 或可以使用 Docker，请优先选择 [ACP 后端](#doc/backends%2Facp) 或 [Docker 部署 Skill-Runner](#doc/backends%2Fskill-runner#推荐docker-常驻部署)。

本地 Skill-Runner 随插件启停，关闭 Zotero 即终止所有任务。运行管理功能：

| 功能 | 说明 |
|------|------|
| **一键部署** | 下载并安装最新版本的 Skill-Runner 运行时 |
| **启动** | 启动本地 Skill-Runner 进程 |
| **停止** | 停止正在运行的本地 Skill-Runner |
| **卸载** | 移除已安装的运行时文件 |
| **打开管理 UI** | 在插件中打开后端的管理界面 |
| **打开技能文件夹** | 打开技能文件的存放目录 |
| **刷新模型缓存** | 更新后端的模型列表缓存 |
| **打开调试控制台** | 查看后端日志输出 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="SkillRunner Local Backend 设置页面" title="SkillRunner Local Backend 设置页面" loading="lazy" /><figcaption>SkillRunner Local Backend 设置页面</figcaption></figure>

## Backend Manager

管理所有后端 Profile：

- 按 Provider 分组显示（SkillRunner、ACP、Generic HTTP）
- 添加/编辑/删除后端
- 每个后端可配置：ID、Base URL、Bearer Token、超时

## 向量检索 {#vector-retrieval}

配置 Synthesis **向量搜索** 使用的嵌入服务。Workbench 与本偏好设置区通过同一套由 Host 持有的设置路径保存。

1. 在 **连接** 中添加或选择连接，并填写便于辨识的名称。勾选**启用向量检索**。
2. 选择 **协议**：OpenAI-compatible、Ollama、TEI、Cohere、Voyage 或 Gemini。
3. 输入 **服务地址** 和精确的 **模型 ID**。**发现模型** 可查找目录接口公开的模型；模型发现是可选步骤，其维度提示不能确定实际输出维度。
4. 选择认证方式：无认证、**Bearer 令牌**，或带请求头名称的 **自定义请求头**。API Key 会加密保存。
5. 需要时展开 **高级选项**。仅在服务要求显式输出尺寸时设置 **Vector dimensions**。对于要求前缀和参数的模型，配置 **查询前缀**、**文档前缀** 以及 `common` / `query` / `document` JSON 参数。
6. 展开 **主备连接** 选择主连接，并按顺序添加备用连接。路由前会先按生效的编码身份筛选备用连接。
7. 选择 **题录元数据**、**附件全文**、**分析内容** 和 **包含主题章节**。清除三个论文来源并保留 Topic 小节，可建立仅含 Topic 的索引。
8. 使用 **保存** 离线保存设置。该操作不发送网络请求，也不启动索引。使用 **保存并测试** 会保存草稿并运行合成查询/文档探测。

探测成功后会记录实际维度和已测试的请求/编码配置。探测失败时配置仍然保存，并标记为“已保存但未验证”。端点或凭据改变会使之前的测试失效。前缀或其他有效编码选项变化会改变索引身份，必须重建后才能使用新编码。

后续操作在 **Synthesis Workbench → 向量搜索** 中完成。展开 **索引详情与维护**，选择 **构建索引**、**更新索引** 或 **重建索引**，再使用 **语义搜索** 查询或通过 **索引内容** 检查内容。完整的构建、维护与查询步骤见 [向量搜索](#doc/synthesis%2Findex-and-citation#vector-search)。

## WebDAV Sync

Synthesis Workbench 的跨设备持久数据同步方案。详见 [WebDAV 同步](#doc/synthesis%2Fwebdav-sync)。

| 设置项 | 类型 | 默认值 | 说明 |
|-------|------|--------|------|
| **启用 WebDAV 同步** | boolean | `false` | 主开关 |
| **Base URL** | string | `""` | WebDAV 服务器地址 |
| **远程路径** | string | `"zotero-agents"` | 远程目录路径 |
| **用户名** | string | `""` | WebDAV 用户名 |
| **密码/令牌** | encrypted | `""` | 密码或应用令牌（AES-256-GCM 加密） |
| **自动同步** | boolean | `false` | 每次变更后自动触发同步 |
| **自动重试** | boolean | `false` | 失败时自动重试 |

操作按钮：Save Settings、Save Credential、Test Connection。冲突选项由服务器当前 `allowedActions` 决定；具体处理流程见 [WebDAV 同步](#doc/synthesis%2Fwebdav-sync#conflict-handling)。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="WebDAV Sync 设置页面" title="WebDAV Sync 设置页面" loading="lazy" /><figcaption>WebDAV Sync 设置页面</figcaption></figure>

## Runtime Data

展示持久化根目录、运行时用量和完整性诊断：

- **持久化根目录**：`<Zotero Data>/zotero-agents/`
- **状态与数据目录**：报告根目录状态、`data/`、`runtime/`、缓存、日志、临时存储和完整性问题
- **目录大小**：显示持久化根目录及诊断区域的当前用量
- **诊断面板**：检测文件系统或数据库问题，例如未清理的 WAL 文件或完整性失败

包括 `<Zotero Data>/zotero-agents/state/synthesis.db` 在内的状态数据库和已应用 Topic 的 `current` 目录在此面板中仅供诊断，不能在这里清理。

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="Runtime Data 与持久化管理页面" title="Runtime Data 与持久化管理页面" loading="lazy" /><figcaption>Runtime Data 与持久化管理页面</figcaption></figure>

## 其他通用选项

- **默认后端**：选择默认使用的后端实例
- **自动启动本地后端**：Zotero 启动时自动启动 Skill-Runner
- **日志级别**：设置日志记录级别
- **启用内置 Markdown 阅读器**：勾选后双击 `.md` 附件在插件内置阅读器中打开；取消勾选后恢复系统默认打开方式（默认开启）

## 设置管理路径

```
Zotero → 设置 → Zotero Agents
├── Workflow 设置
│   ├── Workflow 目录
│   ├── Skill 目录
│   ├── 官方 Workflow 包
│   └── 运行时设置
├── Host Bridge
│   ├── 服务启停
│   ├── 网络与端口
│   └── Token 管理
├── SkillRunner Local Backend
├── Backend Manager
├── Vector Retrieval
├── WebDAV Sync
├── Runtime Data
└── 通用选项
```
