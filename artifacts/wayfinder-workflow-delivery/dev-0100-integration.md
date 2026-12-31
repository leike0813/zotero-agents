# MCP-first 与 0.10.0 主线整合方案

在临时分支 `analysis/mcp-first-dev-0100` 上从 `dev-refactor`（9bb637698）合入 `dev`（bfeed5bc1）。后者基于 `v0.10.0`（236c0c51a），另含两项发布流程修复。冲突以 dev 的已发布行为为准，按下列阶段接回 MCP-first 增量。验证完成前保留原分支，不提交或推送。

## 合并基线

九个文件发生文本冲突。按 dev 优先合并后，类型检查报告 MCP 1 项、SkillRunner 及调用方 14 项、Pi 12 项错误。序列模块缺少导出，阻断三组测试加载。技能清单和审阅镜像检查失败。验证使用与 dev 锁文件一致的现有依赖。

## 1. 恢复协议初始化与序列执行

- 从 dev 恢复 `zoteroMcpProtocol.ts` 的版本协商，保留准入提示、执行工具和授权范围。用 101 套件检查初始化与版本响应。
- 在 `sequenceRuntime.ts` 保留 dev 的异步文件交接、路径身份校验及 Pi 步骤生命周期，接回后端终态判断、工作区缺失处理、持久暂停和重复完成时的延后返回。恢复 154 套件的 HTTP 错误导入。
- 用 154 套件核验工作区复用屏障、独立步骤、重复完成不重派和受管交付。复查类型错误归属与测试加载，单列 Pi 阻塞。

### 阶段一验收记录

恢复序列导出后，154 套件复现工作区创建和轮询两条路径的重复完成错误。恢复暂停态返回后，两条路径通过。101 套件复现三项初始化失败，恢复 dev 版本协商后通过。108 套件另发现执行工具被通用能力校验器拒绝。四个工具现使用 dev 的投影校验器编译各自声明的输入 Schema，继续由原执行入口检查调用方身份。

101、108 共 189 项通过，154、251 共 53 项通过。270、278 仅以 Mocha `--dry-run` 确认能加载 80 项，未执行业务断言。`tsc --noEmit` 剩余 12 项错误均位于 `piSkillRun.ts`，留待阶段二。

## 2. 接入 Pi 受管交付

以 dev 的 `piSkillRun.ts` 为基础，沿用 Pi 1.11、工具预算、权限、校验器复用、修复轮次和会话释放。普通任务用 `submit_skill_result`，受管任务提供 `workflow_execution_` 前缀的 acquire、submit_result、get_submission、report_failure。统一提交约束和修复提示，恢复执行引用和回执。用 270、278 套件覆盖工具交付、重启、重试不重复 apply 和终态释放，保留 dev 的权限边界。

### 阶段二验收记录

`piSkillRun.ts` 已按任务绑定选择结果工具，沿用 dev 的网关、权限、预算和修复轮次。受管任务从准备记录恢复执行引用，提交时核对 Host 回执。重启后只用已成功的 Workflow 回执补齐本地 apply 与终态确认，步骤输出仍由序列处理。

270 套件先复现受管提交失败、重启停在 claimed 和混合调用未计入修复轮次。序列用例补齐注册 Skill、选择上下文及 Host 签发的执行引用，保留逐步应用、交互后统一应用、共享工作区和终态确认断言。另验证报告失败会产生失败回执且不执行 apply。278 套件原样沿用 dev。

Pi 专项 245、270、274、275、276、278 合计 219 项通过。最后复查 270 的四项受管及序列场景均通过。`tsc --noEmit`、本阶段文件 ESLint、Prettier 和工作树增量 `git diff --check` 通过。

## 3. 核验跨模块交付

审查 `runSeam.ts`、`applySeam.ts`、`terminalResolution.ts`、`skillRunnerTaskReconciler.ts`、`skillRunnerForegroundContinuation.ts` 和 `acpSkillRunStore.ts`。在 70 共享套件恢复幂等绑定、迟到终态和业务状态隔离用例。验证 ACP、Pi、SkillRunner 的序列生命周期、Host 回执归属、未协商后端兼容性及恢复后不重复 apply。

### 阶段三验收记录

复查六个模块后，保留合并后的生产逻辑。在 `70-skillrunner-task-reconciler.shared.ts` 恢复三个用例，验证重复绑定不改变执行引用、迟到后端失败不覆盖成功回执、等待与终态快照不改写业务结算。dev 的等待任务健康检查用例保留。

按 [SkillRunner 交付协议](../../docs/components/acp-skillrunner-parity.md#skillrunner-workflow-delivery) 核对恢复边界。新任务只有在后端显式支持时才绑定。已绑定任务沿用原执行引用，缺少交付时报错，不能拿 REST 输出替代。受管序列的后继步骤在创建前重新检查能力。另核验 ACP 断连后的回执结算、Pi 逐步与整组应用、跨任务身份隔离及重复恢复不再次应用。

临时工作树最初缺少 literature-analysis，107 套件有一项读取 runner.json 失败。按 dev 的 gitlink 从本地初始化到 `21dfcda1a1e8c953f900f5592f4fae1f7a01104f` 后整组通过。Node 专项使用 tsx、Mocha 和 Zotero mock，去重后 735 项通过。

| 套件 | 通过数 |
| --- | ---: |
| Workflow 48、55 | 125 |
| SkillRunner 70a、70b、70c、154、167、198、251 | 98 |
| ACP 100、167 和 SkillRunner 107 | 269 |
| Pi 270、278 和 Host Bridge 108 | 194 |
| Workflow 109、162、176 | 49 |

最后一组同时复跑 70a 的 10 项，表内只计一次。类型检查、修改测试文件的 ESLint 和 Prettier、工作树增量 `git diff --check` 均通过。完整 Node 套件与实机验证仍按第五阶段安排。

## 4. 同步生成内容

按 Host Bridge 治理流程核对语义源、基线与发布证据，重新生成技能 manifest 和审阅镜像 PROVENANCE、INDEX 及生成器要求的文件。保留已发布身份与指令，删除清单为空。运行内容与镜像检查。

### 阶段四生成前审阅

语义审阅已执行，`reviewRequired=true`。合并基线为 dev `bfeed5bc15a7cda4b955f06f1672afe8de4a452d`，同时复查原执行协议的基线 `83daa6bded20826dd001b5f92f06e0cbd780f3e4`。批准删除清单为空。本阶段没有语义源改动。下表按包检查器记录实质指令行数与标准化正文字符数。

| 文件 | dev 行数 / 字符 | 合并后行数 / 字符 |
| --- | ---: | ---: |
| CLI SKILL.md | 199 / 42696 | 201 / 43376 |
| CLI command-catalog.md | 165 / 20477 | 165 / 20477 |
| CLI workflow/agent-run.md | 24 / 2246 | 24 / 2246 |
| CLI execution/acquire.md | 新增 | 22 / 2160 |
| CLI execution/get-submission.md | 新增 | 22 / 2155 |
| CLI execution/report-failure.md | 新增 | 24 / 2069 |
| CLI execution/submit-result.md | 新增 | 24 / 2096 |
| Generic 协调器 SKILL.md | 93 / 11232 | 94 / 11569 |
| Hermes Librarian SKILL.md | 115 / 14797 | 116 / 15182 |

CLI 持有命令、授权与回执规则，Generic 判断有限任务的范围和证据，Hermes 按原连接核对回执，定时读取不扩大写权限。四项操作与 CLI 契约、Rust 分派和 Host 授权一致。agent-run 描述符体现外部指派的条件审批和执行引用。双基线包检查通过。未映射、降级、未授权删除、包内重复均为 0。

接受全部 27 项建议深度提示。逐项比对确认下列命令卡与 dev 字节一致，均保留 12 个章节，含输入、结果、完整描述符、错误恢复和操作约束。单命令范围完整，无需补写重复指令。四张新增卡均超过建议深度。

- bridge 下的 backend/list、backend/status、profile/diagnose、profile/inspect、status。
- debug 下的 persistence、status、synthesis/clean-install-reset，navigation 下的 focus-zotero。
- run 下的 permission/get、skill/connect、skill/get，surface 下的 describe、identity。
- synthesis 下的 cache/invalidate、evidence/context、evidence/search、evidence/semantic-search、graph/refresh-metrics、index/status。
- workflow 下的 agent-result/validate、defaults、list、profile/describe、profile/list、profile/refresh、queue/cancel。

### 阶段四验收记录

`render:host-bridge-content` 输出到仓库外的空目录。与临时工作树比对后只需同步 `addon/content/host-bridge-skills/manifest.json` 的聚合摘要。英文内容、消费方指引、双基线包检查及中文镜像检查通过。Host Bridge 169 至 172 共 35 项通过，校验器提示忽略未知格式 date-time。

镜像生成器冻结 171 份源文档。按路径、源文和译文摘要逐项匹配，162 份沿用 dev，9 份沿用 dev-refactor。暂存区 finalize 和 check 成功后，同步生成的 `artifacts/host-bridge-review/INDEX.md` 和 `PROVENANCE.json`，正式目录与生成目录逐文件一致。CLI、Generic、Hermes 的自有与有效文件数分别为 152/152、13/165、6/171。生成器记录的 sourceCommit 为合并前 HEAD `9bb637698ea316e5475509f308c721391c750d8b`，未提交的合并内容由逐文件摘要标识。

候选记录与最近完整回执仍指向 stable `hbrs-d1fb7b09e2a753c3d04d2a2e`。整个 `releases/host-bridge/` 与 dev 一致。单独以原发布源提交复查 `render-host-bridge-release-set.ts --check` 返回 stale。CLI 治理检查显示当前源码指纹为 `b9d2899ee2ddad68efe59de566064eef0853b61dc232c343403a74759cec8d1e`，与 0.5.2 的 `bb038d8cf16b66d785d2e058a9f5d30dc4c5224d0b3eaf317205b0ac26d83093` 不同。四个变化输入是命令契约、Agent Surface v6 Schema、Rust args.rs 和 commands.rs，均来自 dev-refactor。开发内容检查通过，发布身份仍待独立的版本准备与匹配预构建。未改写稳定版证据，未发布。

## 5. 回归验收

依次运行类型检查、MCP 与 Host Bridge、ACP、Pi 生命周期与权限、SkillRunner、Workflow、文件传输和 CLI 契约测试，再查生成物并运行完整 Node 套件。核对 dev 子模块基线。记录失败与未覆盖范围，验收后再将结果带回原分支。

另行追踪已有 OpenSpec 实机任务，分别见 `coordinate-skillrunner-workflow-delivery` 第 6 项、`project-workflow-execution-to-acp-mcp-and-cli` 第 2.2 项、`unify-workflow-file-channel-and-python-rest` 第 3.2 项。覆盖真实后端、隔离 Zotero 与 OpenCode/Hermes、跨平台大文件及 Python ZIP64。

### 阶段五验收记录

第一轮完整 Node 测试暴露 MCP 模块初始化循环。协议加载执行工具定义时，Workflow 控制模块通过 ACP 回到 MCP 服务，服务提前读取尚未初始化的工具常量。用 Synthesis 276 单文件复现，在 `hostBridgeWorkflowExecutionProjection.ts` 将控制模块加载移至参数校验后的调用点。276 的 10 项及工作台分片的 340 项均通过。

第二轮的 157 用例将前一次运行生成的 Python 字节码当成交付文件。改用内置内容检查器的 `compareSkillPackage` 比较实际文件和字节，保留缓存并重跑。没有删除交付文件或放宽业务输出校验。

- `npm run test:node -- --jobs 8` 最终 29 个分片全部通过，6,352 项通过，0 项失败，43 项 pending。报告目录为 `artifacts/test-diagnostics/node/2026-12-31T08-43-55-857Z-4181336/`。pending 包括真实 OpenCode、Zotero 运行时、平台及外部环境用例，未计入通过数。
- `npm run test:host-bridge:rust` 通过 146 项单元测试和 28 项契约测试。用本机测试编译的 CLI 逐项比较 agent-run 和四项执行命令的 `surface describe` 输出，均与生成的描述符一致。
- 根项目、sidebar、dashboard、synthesis 的 TypeScript 检查通过。整合修复文件的 ESLint、Prettier 和相对 dev 的差异检查通过。三个内置 Skill 子模块与 gitlink 一致。
- Host Bridge 内容、包、审阅镜像、内置 Skill 契约、工作流清单、七平台 Synthesis sidecar 和 Windows stdio bridge 检查通过。临时工作树复用依赖的软链接使 esbuild 写入外部路径，导致文献校验器字节检查失败。在独立临时目录按标准布局复用相同版本依赖和本次源码后，`check:canonical-literature-validators` 通过，未改写生成物。
- 分析分支不能自动选择内容频道，按目标分支 dev-refactor 的 dev 频道执行 `check:content-package-release -- --channels dev`，本地内容与已发布的 dev 包不一致。Host Bridge CLI 预构建仍报 `host_bridge_cli_fingerprint_stale`。两项发布前提尚未满足，未构建 XPI、未执行 Zotero 实机与跨平台验收。
