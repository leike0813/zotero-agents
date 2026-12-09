# UI Shell 组件说明

## 目标

提供插件可见入口：首选项按钮、右键菜单、Dashboard 窗口，并把用户动作分发到内核模块。

## 当前职责

- 启动时触发 workflow 扫描并初始化右键菜单
- 右键菜单按 workflow 展示可执行项，并显示不可用原因
- 提供以下入口：
  - 重新扫描 workflows
  - Workflow Settings
  - Backend Manager
  - Task Dashboard

## 右键菜单行为

- 根菜单固定为 `Zotero Agents`（带图标）
- 每个 workflow 对应一个触发项
- 在 `popupshowing` 时动态判定可执行性：
  - 解析 workflow execution context
  - 尝试构建 request
  - 失败则菜单项禁用并附带原因
- Debug-only workflow（`manifest.debug_only: true`）仅在调试模式下显示

## 统一工作台壳层（Workspace Shell）

- 承载方式：
  - host 入口：`src/modules/workspaceTab.ts`
  - web 入口：`src/workspaceApp.ts` + `addon/content/workspace/index.html` + `addon/content/workspace/styles.css`
  - host/web 桥接消息：`workspace:init` / `workspace:snapshot` / `workspace:attention` / `workspace:action`
- 视觉与布局约束：
  - 基于共享 `--zs-*`（`addon/content/shared/theme.css`）通过 Gecko 115 兼容 `color-mix(in srgb, ...)` 在浅/深色下派生 `--ws-canvas` / `--ws-header-bg` / `--ws-track-bg` / `--ws-surface-elev` / `--ws-border*`，不再使用旧版蓝底默认按钮（`--workspace-control-bg`）。
  - 顶部 `.workspace-header` 固定为紧凑单行 44px 桌面壳层栏：左侧 `Zotero Agents` 品牌标识（副标题保留 `data-workspace-label="brandSubtitle"` 供无障碍与宿主本地化同步），居中为滑动式 `Dashboard / Synthesis` 分段切换器（`.workspace-view-switch` + `.segmented-thumb`），右侧提供扁平幽灵态「帮助」「在线文档」「跟随系统 / 浅色 / 深色」三态主题切换器、「刷新」及带红色待处理角标（`.sidebar-toggle[data-attention="true"]::after`）的右侧助手侧栏开关（仍委派 Zotero 宿主侧栏桥接）。
  - `.workspace-main` 设为 `padding: 0`，`.dashboard-mount` 与 `.synthesis-mount` 去除外层边框与圆角，实现嵌入式 Dashboard 与 Synthesis 边到边全出血呈现，同时保持 `visibility: hidden` / `.is-active` 切换以保活 Sigma/WebGL 与滚动状态。

## Dashboard（当前实现）

- 使用 `openTaskDashboard` 打开 browser-hosted 的 `Task Dashboard`。
- 入口事件：
  - `openDashboard` 打开 Zotero Agents Workspace 的 Dashboard 视图
- 承载方式：
  - host 入口：`src/modules/dashboardHost.ts`
  - host 私有实现：`src/modules/dashboard/`
  - web panel：`addon/content/dashboard/*`
  - host/web 桥接消息：`dashboard:init` / `dashboard:snapshot` / `dashboard:action`
- 页面信息架构（Preact 区域隔离 + 共享 `--zs-*` 浅/深色主题 + Gecko 115 `color-mix()` 5 级表面层级 + Full-bleed L0–L4 单一滚动区）：
  - 表面层级与全出血壳层（`addon/content/dashboard/styles.css`）：以 `--zs-bg` / `--zs-text` 通过 `color-mix(in srgb, ...)` 派生 `--dash-canvas` / `--dash-sidebar` / `--dash-surface` / `--dash-surface-elev` / `--dash-surface-code` 5 级层级与细线边框，避免 Zotero 宿主 `--material-background` 将画布、侧栏与内容面压成同色；`.main` 采用 `padding: 0` 全出血布局，所有视图顶部统一使用吸顶 `.dash-view-header`。
  - 只读快照展示扩展（不改变任何 host action 写协议）：`DashboardTabDescriptor` 增加可选 `displayName` / `health` / `activeCount` / `badgeCount` / `badgeTone`，`DashboardHomeWorkflowEntry` 增加可选 `description`，`DashboardBackendView` 增加可选 `backendEndpoint` / `backendHealth` / `activeCount`。
  - 侧栏导航（`TabBarRegion`）：固定 `.sidebar-header`（品牌标识与折叠按钮 `is-sidebar-collapsed`）、扁平列表行与数字胶囊 `count-pill`、按后端类型（`ACP` / `SkillRunner` / `Generic HTTP`）分组且带健康圆点与即时检索；存在调试模式诊断页签时收纳进独立可折叠的「调试诊断」分组（带 `DEBUG` 标签），常规模式下不渲染空分组。
  - `Dashboard Home`：顶部 5 格零间距 `.dash-kpi-strip`（含顶部高亮条与点击状态联动）+ 可检索且可折叠的 Workflow 快捷启动卡片网格（2 行描述、带标签的文档/设置幽灵按钮、主操作运行按钮）+ 状态胶囊/后端下拉/关键词检索的防挤压运行任务表（6 列含操作列）+ README 内联文档子视图（`.zs-back-link` 居首）。
  - `Workflow Options`：全出血双栏可搜索配置工作台（左侧可检索 Workflow 列表显示名称、Provider 徽章与 `workflowId`；右侧吸顶配置横幅与 ACP 缓存刷新操作 + 对齐的 2 列参数/Provider 选项表单与 `.dash-switch` 开关），窄容器自动堆叠，并与独立 `WorkflowSettingsDialogRegion` 保持表单组件 100% 兼容。
  - `Products`：全出血页头内置带计数的 `.dash-seg-control` 分段切换「产物 / Skill 反馈」；产物视图采用全高 3 栏细线分割浏览器（`.product-list-scroll` 列表 + `.product-file-tree-pane` 文件树 + 代码/Markdown 预览，操作栏内嵌 `.product-detail-bar`）；反馈视图配备吸顶子栏 `.dash-sticky-subbar`，保持单飞行导出繁忙态、产物树折叠记忆与按区域独立滚动位置恢复。
  - `Runtime Logs`：全出血页头（总数、`.quota-meter` 进度条预算指示器、`.dash-switch` 诊断模式开关、Gecko 115 安全点击式 `Export & Actions` 下拉菜单）+ 单行筛选工具栏（带计数级别 `.dash-filter-pill`、时间范围、后端/Workflow `CustomMultiSelect`、本地关键词检索）+ 全出血上下文条 + 命令式 300 行保身份日志表与按需展开详情侧栏。
  - `Migrations`：全出血页头（含状态徽章、可切换历史侧栏按钮与扫描/停止/继续主操作）+ 4 步进度指示器（带编号圆点与进度条）+ 4 格 `.dash-kpi-strip` + 首要诊断条 + 共享策略栏 + 分类胶囊/原因/处置/搜索筛选栏 + 防挤压 5 列固定列宽候选表 `.mig-table`（文档含长标题内联展开、状态与原因截断、彩色等宽 `V/U/R/D` 引用计数、策略与详情操作）+ 分页与 `#migration-detail-drawer`（含受影响引用懒加载分页）。
  - `backend:<id>`：全出血页头（健康圆点、类型徽章、端点与 SkillRunner `Runs` / `Management` 分段切换）；`generic-http` 采用全高上下分栏 `.http-split`（顶部任务表 + 底部绑定日志与右侧 Payload 检查器）；`acp` / `skillrunner` 支持本地检索与点击行按需展开右侧 Run Details 面板（含 KV 网格与一键复制 Request ID）；`pass-through` 不展示、不计数、不写入历史。
  - 调试模式诊断视图（编译期生产裁剪，零字节进入发布包）：
    - `Synthesis Sidecar`：全出血页头（`DEBUG` + 生命周期状态徽章）+ 全宽遥测条 `.sidecar-telemetry-strip`（异常时呈告警样式）+ 4 项 `.dash-kpi-strip` + 单行筛选栏（搜索、结果 `.dash-filter-pill`、Operation 多选、`.dash-switch` Show All）+ 保行身份 Trace 列表与右侧 `.span-tree-list` 树状因果链路详情（原生 `<details>` 折叠每个 Span 的 `facts` JSON 与一键复制反馈）。
    - `SkillRunner Connection Audit`：全出血页头（`DEBUG` + 主按钮 Copy JSON）+ 2×4 零间距 `.audit-kpi-grid` + 3 列 `.audit-bar-card` 分布条图 + 本地后端/事件类型/关键词筛选与防挤压 8 列事件表 + 按需展开的右侧脱敏元数据 JSON 检查器。
    - `ACP Trace & Replay`：全出血页头（`DEBUG` + 矩阵进度徽章）+ 琥珀色敏感数据告警横幅 + 两张带步骤圆标的 `.debug-step-card`（Step 1 录制器含 `.telemetry-inline`、`.path-copy-row` 绑定/保存路径快捷复制条及 `.trace-details` 折叠采集上限；Step 2 回放剖析器含对齐输入网格、带非纯色状态符号与实时计时器的 3×3 矩阵、Formal 汇总卡及折叠证据区）。
- 历史数据：
  - 本地持久化（JSON）
  - 固定保留 30 天，写入/打开时清理过期记录
- 可见性策略：
  - backend 页面数据源为 `running + history` 合并视图
  - SkillRunner 在 `/v1/jobs` create 成功后即写入 `requestId`，running 阶段可直接“打开 run”

## SkillRunner 观察与鉴权

- Dashboard 内 SkillRunner run 详情通过 management API 读取：
  - runs/detail
  - chat history
  - pending/reply
  - cancel
  - SSE chat stream（主通道）+ history 补偿
- 管理 API 鉴权使用 `management_auth`（SkillRunner backend 可选字段）：
  - 首次需要凭据时弹窗采集
  - 401 时重新弹窗覆盖保存
  - 与执行链 `/v1/jobs*` 的鉴权配置解耦

## Run Dialog 聊天与等待输入语义

- `run-dialog` 的聊天面现在承接 `assistant_revision`：
  - `/chat`、`/chat/history`、SSE `chat_event` 都允许该 kind 进入共享 chat model
  - `assistant_revision` 不按普通 assistant final 直接渲染
  - 同一 repair family 中，只有赢家 final 主显
  - 被打回 final 以默认折叠的 revision 历史项保留
- waiting-user 输入策略：
  - `open_text` 继续使用现有多行 composer
  - 非 `open_text` 仍展示 prompt-card actions，但 composer 不再隐藏
  - 非 `open_text` 下 composer 切换为 compact 单行模式，并使用独立 placeholder

## 测试点（TDD）

- 菜单初始化与重建
- 菜单项禁用逻辑与禁用原因
- 右键菜单入口事件分发（`openDashboard` + 兼容别名）
- Dashboard tab 切换与 Home/Backend 整页渲染
- Generic HTTP 日志过滤
- SkillRunner 详情页 reply/cancel 与 SSE+history 观察链路
