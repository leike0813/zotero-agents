# Design

## Context

采用 [#26 C20 accepted plan](https://github.com/leike0813/zotero-agents/issues/26#issuecomment-5551922404)，并按 [#58 规划地图](https://github.com/leike0813/zotero-agents/issues/58) 与 [#68 完整交接决议](https://github.com/leike0813/zotero-agents/issues/68#issuecomment-5967268824) 承接完整候选。既有 1.0.0 SDK、独立模型目录和 ChatGPT 阶段证据继续按其历史身份保留；当前候选声明精确升级 core/ai 至 1.11.0，并包含两个 owner 的原生 subagent 工具。v0.9.0 的固定 dev commit 基线仍为 `9218f30899e47d6e9b852dec978be81b1f802c2f`；旧候选尝试仅作回归参考。

## Goals / Non-Goals

用现有 receipt 和 runner 完成可重跑的候选验收；外部服务、平台、清理和实际效果都必须有证据。发布、提交、分支切换和依赖安装不在本次执行范围。

## Decisions

- **一个候选身份**：source commit、dirty、XPI SHA-256、版本和构建容量。最终 XPI 的构建容量为 12，性能回执另记实际负载并发数。正式证据要求 clean source；开发证据可收集但不能成为发布通过。目录或摘要文件不能代替实际 artifact 字节。
- **薄聚合**：兼容证据读取现有 `zotero-agents.zotero-compatibility-receipt.v1`，其余新增证据仅承载缺失的度量和人工确认。通过状态和 blocking 独立，必需项不能用 not_applicable 消失。所有尝试保留，最新有效尝试决定状态，错误候选不得覆盖匹配结果。
- **矩阵 SSOT**：`tests/zotero/compatibility-matrix.json` 决定目标和 blocking；C20 自身完整 Pi 验收不得以未晋升的通用 E2E 单元自动豁免。保留现有通用矩阵晋升流程。
- **安装扩展证据**：每个 mainBehavior 宿主增加 catalog 和 development-cleanup 必需项，与既有 full/PI/XPI 项并存。扩展 evidence 使用实际 host ID/version、正式 XPI 安装事实和封闭观察集合；实际版本必须等于矩阵目标，临时 add-on 不能认证正式安装。目录记录 A/B revision 及同一 runtime，证明同一候选独立更新、冻结、安全恢复和官方 HTTP；清理记录 synthetic-development-cleanup 与至少两次启动，保留其它配置/default/history/workspace/effect receipts。仅结构字段进入报告，不携带 profile 路径、凭据、响应或用户内容。
- **SIWC 人工 inventory**：由当前候选完成浏览器授权、账户发现、文本、namespaced function/result continuation、实际 completed/usage、刷新或复用、退出、清除后不可用和重连；搜索另保存实际结果、completed 与引用。受控取消、迟到和额度暂停由行为测试覆盖，不刻意耗尽真实订阅。已有实际账号阶段观察不替代正式安装 XPI 和带 confirmer 的人工 receipt。
- **升级基线**：从固定 dev commit 导出到临时目录，复用已有依赖和构建工具，本地 v0.9.0 XPI 保存 SHA-256；先在独立 profile 运行旧插件创建受控 ACP/SkillRunner 配置和历史，再安装候选验证数据。
- **构建控制**：只用于测量的编译期 Pi 注册排除与容量探索；正常构建始终启用 Pi。正式候选拒绝测量控制。原浏览器 builtin guard 保持精确。
- **目录与预算**：保留完整内置模型目录。用户决定修订大小规格：raw 增量上限为 20 MiB，gzip 为 1.5 MiB，XPI 为 2 MiB。完整目录的开发测量 raw 约 15.57 MiB、gzip/XPI 均不足 1 MiB，raw 上限留有约 4.43 MiB 余量。测量脚本与验收器共用 `src/config/piRuntimeBuild.ts` 的预算；仅超过修订后的任一上限时需要候选绑定的人工例外。旧测量及失败记录保留，clean 最终候选按新预算重新测量。
- **容量**：Windows/Linux Zotero 10 均探索 4/6/8/12 并发，最终候选在 6 并发下验收延迟、RSS 和任务完整性。实际占用 7–12 槽时持续显示性能告警，回落到 6 槽时清除。硬上限 12 槽，其中两个预留前台；满载后请求在原队列等待符合准入条件的空槽。60 秒预热、60 秒 idle、15 分钟负载、120 秒 settle，禁止强制 GC。
- **lane 归属**：用户批准新 Auto Skill Run 进入 background；模式在 admission 固定，Auto 的继续仍属 background。Conversation/Interactive 使用 foreground，安全启动续跑保持 background。统一在 Skill Run turn 的既有准入点选择 lane，复用生命周期的总量、后台上限、前台预留及 FIFO；测试通过实际 dispatch 与容量观察验证，不能改写 lane。
- **报告与门禁**：JSON/Markdown 投影仅输出安全身份、结构化数值和相对 artifact 引用。现有 coordinator 同时保留 Node full/lint、Host Bridge 和 content gates。候选变化使证据失效，文档/归档复用必须明确证明 XPI 和测试定义均不变。
- **当前 Pi SDK 与 subagent 候选**：执行 SDK 精确锁定 `@earendil-works/pi-agent-core` / `@earendil-works/pi-ai` 1.11.0；模型目录 seed 继续独立管理，运行时保留 Zotero browser 边界。Conversation 与 Skill Run 各暴露一个父级原生 subagent 工具。每批 1–16 个独立上下文任务、最多四个并发，结果按输入顺序汇总且单项失败隔离；共享父租约并至多复用一个额外 background 余量，取消后按物理结算释放占用。读操作受限于文件、库、检索和已授权网页；写任务须声明路径、独占临时目录或库 ID，每批统一走一次审批或自动批准。自动策略无批准时拒绝写入但保留只读任务；不授予递归 Shell/MCP 控制、提交或超出当前 Skill 的权限。子模型可选模型与推理设置，默认继承本轮主模型选择。进度与终态写入同一工具调用记录，用量归入父 turn。

## Files

- 新增聚合入口及专用 tooling test；修改现有 release gate 与其测试，package commands。
- 扩展既有聚合器的 installed evidence 与公开测试，复用 installed-plugin/full E2E 收集独立目录与合成清理事实；不新增 runner、矩阵目标或目录 owner。
- 构建配置和最少 Pi composition 入口支持大小对照；新增 measurement script/test。
- 修改 compatibility fixture/matrix/worker、XPI suite、现有 mock 生命周期、family catalog；新增 full Pi 行为用例。
- 修改 lifecycle 常量测试与 performance digest，新增现有 runner 内的容量用例。
- 修改 `piSkillRun.ts` 的统一 lane 选择，扩展既有 owner/lifecycle 行为测试；补充 `pi-runtime-lifecycle` delta 和项目准入约束。
- 新增 `docs/dev/pi-runtime-acceptance.md`，更新交接与 verification；不复制整个迁移测试体系。

## Risks / Trade-offs

- Windows/macOS 和真实账号可能不可用 → 完整保留 missing/failed，继续完成可执行基础设施及本机检查。
- 工作区未提交 → 开发证据不能冒充 clean final candidate；不能擅自提交以越过门禁。
- 严格排除注册影响 shared imports → 真实控制构建测量导入图，禁止深层任意 stub。

## Migration Plan

候选测试使用隔离 profile；用户数据与每日 profile 不参与。发布交给另行授权的现有流程；回滚用更高 patch 保留 Pi 数据，禁止破坏性降迁移。
