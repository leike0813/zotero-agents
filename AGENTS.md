# 项目说明

本项目用于开发一个 Zotero 插件，作为 ACP Agents、Skills-Runner 后端服务以及其他 API 的一个通用前端。

# 项目特点及目标

1. 插件目标版本为 Zotero 7、9、10 和 11。
2. 插件以 zotero-plugin-template 项目为模板开发。
3. 插件采用模块化、工作流可插拔的设计理念。插件本体提供通用的 UI 界面及菜单。内部通过统一的工作流协议，由各组件分别按流程执行任务。插件本身不包含任何具体的业务逻辑。业务逻辑由用户通过“可插拔”的工作流文件或工作流包来声明和定义。
4. 插件主要以通过ACP协议调用Agent工具为目标开发，兼容旧的Skill-Runner后端服务，但也应设计为兼容其他通用的REST API后端。

# 局部故障隔离

- 启动、迁移、扫描和批处理先确定可独立完成的最小单元与共享前提。记录失败单元的身份、稳定错误码和恢复状态，继续完成后续独立单元，保留原始数据及成功结果。终止整批或整服务须有共享前提失效的证据。修改相关路径时，用「成功、失败、成功」用例验证失败后的单元仍能完成，并覆盖共享故障。

# 文件系统路径硬约束

- 工作区的输入清单和准备快照统一写入 `.audit/<skillId>.<n>/`，仅 ACP 使用 `.acp/<skillId>.<n>/` 保存协议诊断。Pi 的 `.audit/pi/audit.ndjson` 独立回收。恢复沿用已记录的旧路径，业务产物扫描排除新旧审计根目录。详见 `docs/components/acp-skillrunner-parity.md`。

- 修改文件写入、目录创建、移动、归档、附件暂存或相邻输出时，先读 `docs/components/runtime-persistence-governance-ssot.md` 的 Safe Operation Paths；完整路径预算与适配器选择统一由 `runtimePersistence.ts` 持有。
- 操作须在修改旧数据前按实际消费者能力校验最终、暂存、备份及下游派生路径；内部名称长度有界，临时目录独占预留，清理仅限已取得的所有权。普通 Windows I/O 的扩展路径转换仅由 runtimePersistence 适配器持有；对外兼容路径使用短副本和独立预算，预算不足安全拒绝，不修改系统开关或迁移用户目录。

# 目录结构

- 插件 TypeScript 源码：`./src`（入口 `index.ts`，通过 esbuild 构建到 `./addon`）
- 插件静态资源：`./addon`（manifest.json、bootstrap.js、prefs.js、content、locale、icons）
- 内置 Skill 定义：`./skills_builtin`、Skill 模板源码：`./skills_src`
- 内置工作流定义：`./workflows_builtin`
- OpenSpec 规格与变更记录：`./openspec`
- Synthesis 共享包（npm workspaces）：`./packages`
- 参考文档/子模块：`./references`

```shell
.
├── .github/workflows/        # CI、发布与预构建 workflow
├── addon/                    # Zotero 插件静态资源
│   ├── bootstrap.js          # 插件引导入口
│   ├── manifest.json         # 插件清单
│   ├── prefs.js              # 首选项默认值
│   ├── content/
│   │   ├── dashboard/        # Dashboard 页面（index.html, app.js, styles.css 等）
│   │   ├── synthesis/        # Synthesis 工作台页面
│   │   ├── workspace/        # Assistant Workspace 页面
│   │   ├── sidebar/          # 侧边栏页面（HTML/css；JS 由 src/sidebar 构建为 bundle）
│   │   ├── harness/          # 只读 Harness 测试页面
│   │   ├── help-center/      # 帮助中心入口
│   │   ├── help-docs/        # 内嵌帮助文档（多语言）**自动生成，不要直接修改！**
│   │   ├── host-bridge-skills/  # Host Bridge 内置 agent skill 包
│   │   ├── components/       # 可复用 Web 组件
│   │   ├── shared/           # 静态共享资产（css、markdown renderer、theme、vendor libs）
│   │   ├── acp-runtime-prompts/  # ACP 运行时 prompt 模板
│   │   ├── acp-skill-patches/    # ACP Skill Patch 模板
│   │   ├── markdown-reader/  # Markdown 附件阅读器
│   │   ├── icons/            # 插件图标
│   │   ├── preferences.xhtml # 首选项面板
│   │   └── zoteroPane.css    # 主窗口注入样式
│   ├── locale/               # 多语言 FTL 文件（11 种语言）
│   └── bin/                  # Host Bridge CLI 预编译二进制（按七平台分目录 + zotero-bridge-release.json 身份文件）
├── docs/                     # 架构文档与 ADR
│   ├── adr/                  # 架构决策记录
│   ├── components/           # 各组件设计文档（52 篇）
│   ├── dev/                  # 开发与运维文档（Zotero E2E、实机测试二进制）
│   └── synthesis-layer/      # Synthesis 层设计文档
├── references/               # 固定版本的外部参考资料与源码基线（Zotero-7/9/10/11 与 Skill-Runner 为 submodule）
├── src/                      # TypeScript 源码
│   ├── index.ts              # 插件入口
│   ├── addon.ts              # 插件基类
│   ├── hooks.ts              # 生命周期钩子
│   ├── workspaceApp.ts / synthesisWorkbenchApp.ts  # 页面入口
│   ├── modules/              # 核心跨层模块（~342 个文件）
│   │   ├── acp/              # ACP transport、chat、skill run 与 diagnostics
│   │   ├── assistant/        # Assistant workspace 与 publication
│   │   ├── workflow/         # 工作流 catalog、settings 与 UI
│   │   ├── workflowExecution/ # 工作流执行子模块（23 个文件）
│   │   ├── skillRunner/      # SkillRunner connection、runtime、run 与 surface
│   │   ├── hostBridge/       # Host Bridge server、MCP、permissions、workflow 与 CLI
│   │   ├── zoteroHost/       # Zotero Host adapter 实现
│   │   ├── synthesis/        # Synthesis 子模块（23 个文件）
│   │   ├── harness/          # 只读测试 Harness 子模块
│   │   ├── dashboard/        # Dashboard 页面 controller 与渲染器
│   │   ├── preferences/      # 首选项面板
│   │   ├── pluginStateStore/ # 插件侧持久化
│   │   └── ...               # 其他模块（backendManager, debugMode, runtimeLog, notificationHub 等）
│   ├── providers/            # 后端 Provider 实现
│   │   ├── acp/              # ACP Provider
│   │   ├── generic-http/     # 通用 HTTP Provider
│   │   ├── pass-through/     # 透传 Provider
│   │   └── skillrunner/      # Skill-Runner Provider
│   ├── backends/             # 后端注册与类型
│   ├── workflows/            # 工作流引擎核心
│   ├── utils/                # 工具函数（locale, prefs, path, fileSystem, wait, window, ztoolkit 等）
│   ├── config/               # 默认配置
│   ├── jobQueue/             # 任务队列
│   ├── platform/             # 平台抽象（command, env, path, subprocess）
│   ├── schemas/              # JSON Schema 定义
│   ├── workers/              # Zotero worker 侧实现（runtimeFileRangeWorker）
│   ├── dashboard/            # Dashboard 页面 Preact 区域与 controller
│   ├── synthesis/            # Synthesis 页面 Preact 区域与 controller
│   ├── shared/               # 共享前端组件与跨边界契约（citation graph, topic timeline, assistant wire/snapshot contract）
│   └── sidebar/              # 侧边栏页面 JS（ES module .js，esbuild 打包到 addon/content/sidebar/*.bundle.js；只允许 import 相对路径与 src/shared）
├── tests/                    # 测试（~326 个 *.test.ts）
│   ├── zotero/               # Zotero 运行时测试基础设施（compatibility、core、e2e、ui、workflow）
│   ├── host-bridge/          # Host Bridge 专项测试
│   ├── ui/                   # UI 测试
│   ├── runtime/              # 运行时测试
│   ├── tooling/              # 测试工具链自身的测试
│   ├── workflows/            # 工作流引擎测试
│   ├── workflow-*/           # 各工作流的专项测试（literature-*、mineru、tag-*）
│   ├── acp/ assistant/ dashboard/ shared/ synthesis/  # 各领域测试
│   ├── zotero-host/          # Zotero Host adapter 测试
│   ├── skillrunner/          # SkillRunner 测试
│   ├── helpers/              # 测试辅助工具
│   ├── fixtures/             # 测试 fixtures
│   ├── setup/                # 测试环境初始化
│   └── mock-skillrunner/     # Mock Skill-Runner 服务
├── scripts/                  # 构建、治理与运维脚本（按交付域分组：host-bridge、content-package、stdio-bridge、synthesis、system-e2e、internal）
├── skills_builtin/           # 内置 Skill 定义（26 个 skill 目录；literature-analysis / literature-explainer / literature-translator 是 submodule）
├── skills_src/               # Skill 模板与合约源码
│   ├── topic-synthesis/      # topic-synthesis 合约、运行时、模板
│   └── literature-deep-reading/  # literature-deep-reading 合约与渲染器
├── workflows_builtin/        # 内置工作流包定义
│   ├── literature-workbench-package/  # 文献工作台工作流
│   ├── synthesis-layer/      # Synthesis 工作流
│   ├── mineru/               # MinerU 工作流
│   └── workflow-debug-probe/ # 调试探针工作流
├── openspec/                 # OpenSpec 规格与变更管理
│   ├── config.yaml
│   ├── specs/                # 规格文件（365 个 capability 目录）
│   └── changes/              # 变更记录（含 archive）
├── packages/                 # npm workspaces（synthesis-application、synthesis-contracts、synthesis-engine、synthesis-repository）
├── profiles/                 # Hermes Profile 发布目录
├── profiles_src/             # Hermes Profile 源文件
├── contracts/                # Host Bridge 与 Synthesis sidecar 跨语言契约
├── releases/                 # 受治理的发布身份与 receipt
├── rust/                     # Zotero Bridge、stdio Bridge 与 Synthesis sidecar
├── artifacts/                # 开发过程工件（设计评审、审计报告、playbook 等）
├── assets/                   # 共享资产（Skill Runner 输出合约 Python 库、站点图片）
├── feeds/                    # 内容订阅 feed
├── site/                     # Docusaurus 用户文档站点
├── tools/                    # 开发辅助工具
├── typings/                  # TypeScript 类型声明（global、i10n、prefs）
├── non-existing-zotero-data/ # 模拟 Zotero 数据目录（用于测试，.gitignore 排除）
├── .env / .env.example       # 环境变量
├── package.json              # Node.js 依赖与脚本
├── tsconfig.json             # TypeScript 配置（另有 dashboard / sidebar / synthesis 三份子配置）
├── zotero-plugin.config.ts   # 插件构建配置
├── eslint.config.mjs         # ESLint 配置
└── README.md                 # 项目说明
```

## Agent skills

### Issue tracker

Issues are tracked in this repository's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Domain docs

This is a single-context repository using a root `CONTEXT.md` and root `docs/adr/`. See `docs/agents/domain.md`.

# 注意事项

- **如无必要，勿增实体！**
- 遵循全局AGENTS.md的指示
- 首先，敲定开发方案，再进入执行阶段
- 开发过程注重文档化
- 采用TDD模式：每一步开发前先写测试用例，再围绕测试实现
- **切勿将Node.js环境中才能使用的代码用于插件环境**

## 插件构建前准备

- Agent 执行插件 build 前，必须使用 [zotero-agents-build-preflight](.agents/skills/zotero-agents-build-preflight/SKILL.md) 核验并同步所需原生二进制、Host Bridge 配套技能、内置技能与共享生成物；全部必需组件取得当前同步证据后再继续构建。
- 普通 `npm run build` 必须在帮助文档生成和 XPI 打包前运行 `npm run check:synthesis-sidecar-runtime-freshness`；七个平台的 Synthesis sidecar bundle 缺失、损坏或指纹漂移时停止构建。
- 内置内容同步后，preflight 必须运行 `npm run check:content-package-release -- --current-branch`：`main` 检查 stable/beta，所有 `dev` 开头的分支检查 dev；其他分支和 detached HEAD 需明确范围。内容漂移或证据不足阻止 build，普通 build 不授予发布权限；实机测试还须安装对应频道的当前内容包。
- Windows stdio bridge 的 fresh 判定以 `npm run check:stdio-bridge-freshness` 为准：它校验中性 stdio bridge crate 与构建/打包脚本 fingerprint、二进制、`.sha256` 与 build record 三件一致，`sourceHead` 仅用于追溯。证据缺失或指纹不符时须在 Windows 重建（`npm run prebuild:stdio-bridge`），不能用手工日期或 HEAD 推断 fresh。
- preflight 全部 fresh 后默认直接运行一次目标 build（默认 `npm run build`），无需另行确认；显式只读或仅准备请求停在准备结果；本 skill 由外层 build 流程调用时交回该流程继续原命令。

## E2E 测试约束

- Pi 发布按同一干净候选、XPI 与宿主累计功能验收，保留失败记录，局部复跑只覆盖失败和漏跑项。容量探索和最终性能测量仅按明确请求执行，不阻塞常规发布。证据格式见 `docs/dev/pi-runtime-acceptance.md`。

- `npm test` 是完整常规套件入口；Node-only 使用 `npm run test:node`。gate 的 Node 阶段不得回调 `npm test`。常规 gate 固定离线并清除 live/gold/resume/grep/family 过滤；WF-01 使用既有 runner 的完整 family 选择，PR Linux 10、main/release Linux 7/9/10 为独立阻塞单元，不自动重试。

- `npm run test:deep` 在常规套件上加入超大跨语言压力探针；PR/release 保留完整压力覆盖。性能调查使用 `-- --profile`，并发度使用 `--jobs N`；比较耗时时将覆盖范围变化、Rust 补充采样和同覆盖加速分别报告，详见 `docs/testing-framework.md`。
- 常规跨语言检查以 `--routine` 明确将超过样本行数/字节预算的探针列入 `deferredToDeep`，不计为已覆盖；缺少种子、遍历截断、验证预算耗尽与普通覆盖缺失仍须失败。

- `npm test` 失败后继续尝试全部阶段、native 子步骤和 Zotero 域，最终返回首个失败退出码；用户中断终止后续执行。控制台仅显示进度和状态图表，排错读取 `artifacts/test-diagnostics/npm-test/latest.json` 指向目录中的 `failures.md`、`summary.json` 与日志。PR/release gate 和独立调试命令保留各自失败策略；缺失用例结果不得视为通过。

- 修改内置 Workflow 的参数、请求 hook、序列或 Skill input/parameter Schema 时，运行 `tests/workflows/builtin-skill-request-contracts.test.ts` 的生产请求契约测试，并为新增生产者及影响请求形状的分支补充场景；覆盖边界与执行命令见 `docs/components/acp-skillrunner-parity.md` 的 Builtin producer contract verification。

- Zotero E2E 统一使用 `tests/zotero/e2e/full` 与 `npm run test:zotero:e2e`；不得另建平行 runner。
- 真实库与 profile 只能作为只读来源复制到 `.scaffold/test` 后运行，测试不得直接修改来源目录。
- 金例只提交去标识化结构契约，不得提交标题、作者、正文、本地路径或原始数据库。
- E2E 必须使用当前源码构建的本地 Synthesis sidecar。Citation Graph 生命周期压力测试使用 `npm run test:zotero:e2e:stress`。

# Zotero 源码参考基线

- `references/Zotero-7` 固定到 tag `7.0.32`（commit `188c54c186fbbaa6889145986d43ba64160a44fa`）。
- `references/Zotero-9` 固定到 tag `9.0.6`（commit `7132587c2d6d56725debe64908733a8140bc6be3`）。
- `references/Zotero-10` 固定到 tag `10.0.1`（commit `36749bd0bd4fdac9ee46c16f7aa7bed094a0851f`）。
- `references/Zotero-11` 固定到 tag `11.0.1`（commit `68178eda54e771020b3159bd52a1cb27620ef285`）。
- 四个目录是 shallow submodule，只初始化 Zotero 主仓；嵌套 submodule 仅在明确需要审计对应源码时按路径初始化。
- 四个目录在 `.gitignore` 中精确排除，默认 `rg`、CodeGraph、Prettier、ESLint 和 TypeScript 检查不得扫描这些参考源码；有意调查时使用 `git -C references/Zotero-10 …`、`rg --no-ignore …` 等显式命令。
- 更新基线时，先选择稳定 tag 并核对 tag 指向的 commit，再更新 gitlink；同时审阅 `tests/zotero/compatibility-matrix.json`、兼容性文档与公开支持声明。不得跟踪维护分支头。

# Submodule 基线策略

- 全部 submodule（`references/Zotero-7|9|10|11`、`references/Skill-Runner`、`skills_builtin/literature-analysis|explainer|translator`）都是固定版本 gitlink 基线，`.gitmodules` 以 `update = none` 声明：git 不自动移动它们，`git submodule update --remote` 是空操作。
- 初始化或重置基线用 `git submodule update --init --checkout -- <path>`；`--checkout` 不可省，`update = none` 会跳过默认 checkout。
- 升级基线走显式流程：获取上游发布引用并核对完整 commit SHA，再用 `git checkout --detach <SHA>` 固定工作树，父仓库记录 gitlink。按 tag 发布的上游须核对 tag 与 commit；无 tag 的技能聚合仓须核对已发布包分支的内容及完整 SHA。Zotero 参考基线仍使用稳定 tag；不使用 `--remote` 自动追踪，也不以浮动分支引用代替固定 commit。暂存和提交遵循当前任务的 Git 授权。
- `skills_builtin/*` 的内容经 `git ls-files --recurse-submodules` 进入 content package，读的是子模块工作树：checkout 偏离 gitlink 会把未固定内容打进产物，因此工作树必须与 gitlink 一致。
- `references/*` 是文档与参考源码，不是构建输入；其 gitlink 变动不影响构建与发布产物。

# 本机实机测试二进制

- Linux x86_64 与 Windows x86_64 的 Zotero 正式版安装树存放在仓库外 `zotero-hosts/`：`archives/` 保留官方归档字节，`linux-x86_64/<version>/Zotero_linux-x86_64/` 与 `windows-x64/<version>/Zotero_win-x64/zotero.exe` 是可直接启动的安装树。Linux 侧根在 `~/Workspace/Artifact/Zotero-Skills/`，Windows 侧根在 `D:\Workspace\Artifact\Zotero-Skills\`。属于本机测试数据，不进入仓库，也不参与构建或发布。
- 实机基线包含 7.0.32、9.0.6、10.0.2、11.0.1。11.0.1 的 Windows 归档在 Linux 侧验证，Windows 实机启动证据单独取得。7.0.32 与 9.0.6 的摘要与 `tests/zotero/compatibility-matrix.json` 一致；10.0.2 是 Zotero 10 线路的稳定版（官方已推进到 10.0.3），而矩阵的 `zotero-10-*` 目标仍固定 10.0.1，两者的补丁版本差异是有意保留的，不得据此改矩阵。
- 平台记录分文件：Linux 侧是 `manifest.json`，Windows 侧是 `manifest.windows-x64.json`，后者额外记录归档条目与安装树的逐条比对结果和启动验证方法。
- 手工启动会在安装树里写入自动更新残留（`active-update.xml`、`updates/`），可能让安装树静默偏离目录名标注的版本；实机验证优先走 `npm run start:direct`，它经 `patchPrefsJs` 关闭自动更新。Windows 的 `zotero.exe` 是启动器桩，转交请求后立即退出，判断 Zotero 是否在运行要按安装树路径查进程。
- 来源、摘要、启动、污染恢复与刷新流程见 `docs/dev/zotero-host-binaries.md`。

# Host Bridge Agent-facing Surface硬约束

- 修改 Host Bridge 三个 agent-facing surface 的语义源时，除非当前已批准方案逐项明确列入删除清单，否则不得压缩、删除、归并、重排或以更薄的概述改写任何现有指令。
- 新增指令必须与相邻现有指令保持同等厚度、同等详细程度，并覆盖相称的适用条件、决策分支、证据要求、完成条件、失败处理与恢复路径。
- 修改前必须记录固定 baseline commit、受影响的 materialized 文件指标和明确删除清单；修改后必须报告 unmapped、downgraded、unauthorized dropped 与 intra-package duplicate 四类计数。
- materialized `SKILL.md` 与直接引用的 reference 除绝对深度门禁外，还必须相对固定 baseline 保持 substantive instruction line count 不下降，normalized prose character count 不低于 baseline 的 95%。
- 相对厚度门禁只能发现明显变薄，不能替代逐条语义 parity 审阅；即使行数或字符数通过，也不得据此授权压缩、归并、重排或删除。
- 只允许删除已批准清单中的语义单元；本次外置队列迁移仅允许删除 Hermes 自有 workflow plan/plan-entry/reservation/batching/replay 队列指令，不得影响通知、watched runs、attention、catalog/index、maintenance、receipt、cron read-only 或 Generic Input Planning v2 指令。

# Assistant Workspace UI硬约束

- Zotero 11 的库视图与窗口分别管理。按视图挂载工具栏和侧栏停靠点，窗口内复用 Assistant Shell。按实际标签身份选择库视图，异步操作不得换到其他来源。关闭视图或窗口不得注销其他窗口和插件级服务。Workspace 与 Synthesis 单例由实际所属窗口激活和释放。

- Pi Conversation 与 Skill Run 的快照和增量共用 `piWorkspaceTranscript.ts`。显示模式过滤先于可见计数，按原始字节预算确定相邻页，重新读取不能覆盖更新的事件。同一文档同一 owner 切回时刷新内容并保留阅读位置，切换 owner 或文档仍先发 loading。

- 回复提交以既有 actionId 和 source/owner 隔离，点击后先发布本地提交反馈并锁定重复提交；排队、会话恢复和 transcript hydrate 不得阻塞本地用户消息显示。正式回声按 transcript item identity 合并，不能按文本去重；提交失败保留错误行和可恢复草稿，后续 agent 执行失败不得回写为回复被拒。认证输入不得进入本地 transcript 回声。

- transcript/prompting 是 Assistant Workspace 中最高频的更新路径，transcript 渲染必须与 toolbar、banner、plan、hint、reply、context drawer、details drawer、permission drawer 等非 transcript DOM 渲染解耦。
- 任何 Assistant Workspace / ACP Skills / ACP Chat / SkillRunner 面板改动，都不得把 transcript revision、transcript page signature、streaming chunk、transcript item/event count、prompting event tail 或 log tail 放入整面板 chrome render key。
- transcript-only 更新只能触发 transcript region 渲染；不得重建 Runner pane、details drawer、context drawer 或其它非 transcript managed region。
- transcript loading/spinner 也是 transcript region 的一部分，必须按 panel owner scope（例如 backend/conversation、requestId、taskKey）隔离；同一 owner 的同一 loading 语义状态不得反复清空 transcript window 或重建 spinner。
- 如果需要刷新非 transcript region，必须使用该 region 自身的稳定 signature（只能包含该 region 用户可见内容和打开/折叠状态）作为组件 props 的 memoization 比较键（`src/sidebar/components/regionEquality.ts` 的 signature equality）；signature 语义不因实现机制变化而放宽。
- 所有 Assistant Workspace shared managed regions（toolbar、banner、plan、hint、reply、context drawer、details drawer、permission drawer）都是独立 Preact 组件，经由区域级 props memoization（signature equality）隔离；不得让 transcript-only/loading/streaming snapshot 直接触发这些区域的 clear/rebuild。transcript region 由 `TranscriptRegion` 组件包裹的命令式渲染器（`src/sidebar/assistantTranscriptRenderer.js`）持有，其虚拟滚动与行身份语义不受 chrome 组件重渲染影响。
- 涉及 transcript 渲染、prompting、snapshot、drawer/details 的改动必须补充或更新能锁定上述 DOM identity 不变量的测试。
- cold transcript 前台渲染必须 page-first，不得以 full mirror hydrate 完成为首屏 transcript page 的正确性前提；`transcript page ready` 与 `full mirror ready` 是两个独立状态。
- Assistant Workspace 中任何 selected transcript owner 切换都必须 owner-first：ACP Chat conversation/backend 切换、ACP Skills run 切换等路径必须先发布新 owner 的 loading-first/empty snapshot；indexed page read 与 full mirror hydrate 不得阻塞 owner first paint。
- live/prompting/lifecycle-open transcript mirror 必须 pinned，不参与 cold mirror LRU 淘汰；cold full mirror cache 只是性能缓存，不能成为 transcript 可见性的必要条件。
- cold full mirror LRU 按 owner 维护：ACP Skills 使用 `requestId`，ACP Chat 使用 `backendId + "\n" + conversationId`；缓存命中可以加速切换，缓存未命中必须仍能通过 indexed page read 渲染 selected page。
- SkillRunner transcript owner 使用 `requestId`（未分配 requestId 的 local run 回退 `runKey`）；SkillRunner 不维护 cold full mirror cache——有界的内存会话历史（上限 500 条）即是 mirror，分页读直接由其供页，transcript 以 snapshot 形式发布（无增量通道）。
- 新增 transcript cold-load / hydrate / mirror cache 逻辑时，不得把分页缓存设计成正确性 SSOT，也不得改写历史 transcript store 格式来满足 UI 首屏性能。
- toolbar/banner/reply 区域折叠（`src/sidebar/assistantRegionCollapse.ts`）是容器 class 驱动的纯 chrome 表现态：只能切换区域容器上的 `is-region-collapsed` class 与 root 上的 `data-collapse-stage` 属性，不得进入任何区域的 signature/render key 或 panel DTO，不得触发 transcript 或其它区域的重渲染；折叠把手必须挂在区域容器上（Preact managed mount 之外）。

# Dashboard / Synthesis 页面约束

- 向量嵌入配置的协议、端点、模型发现和凭据由 Host 持有；首选项与 Workbench 保存共用 `submitSynthesisEmbeddingSettings`。索引身份绑定模型、实际维度、前缀及生效的 query/document 参数 `encodingOptionsKey`，连接测试另绑定请求配置和凭据版本；地址或密钥变化需重测，编码变化需显式重建。发现、保存与合成测试均不启动索引维护。

- 同一嵌入端点的查询与文档编码共享并发配额。调整排队、重试或测速时，按 [Synthesis 运行与重建](docs/synthesis-layer/runtime-and-rebuild.md) 验证慢响应、并发请求与排队取消。前台排队和恢复耗时计入操作总时限。

- 向量构建、重建和增量更新由持久维护回执管理，按来源组保存进度，时限只约束单步 I/O 和发布后尾部任务。Workbench 重开后从检索状态读回任务。改动生命周期或语义取证时，先读 [Synthesis 运行与重建](docs/synthesis-layer/runtime-and-rebuild.md) 和 [Broker 检索适配边界](docs/components/zotero-host-capability-broker-ssot.md)。语义证据读共用已发布索引与当前来源校验，检索不可用时返回原因。

- 页面源码分别由 `src/dashboard/` 与 `src/synthesis/` 持有，HTML 提供固定区域容器；构建产物不得恢复为 `addon/` 下的手写页面实现。
- 各 Preact 区域仅以自己的可见数据和交互状态比较 signature。日志、trace、graph-page 和 surface 更新不得进入无关 chrome 区域的比较输入。
- Sigma 实例、camera 与 graph page 累积由 Graph 区域和页面 controller 持有；chrome 更新不得重建 graph 容器。页面卸载必须清理所属监听、observer 和计时器。
- Windows Synthesis browser 创建前的 D3D11 模块保护由 `src/platform/windowsGraphicsRuntime.ts` 统一执行，OS PIN 保持代码映像到进程退出；其所有权独立于 Tab、窗口和插件 JS 生命周期。涉及原生关闭崩溃的验收须遵循 `docs/dev/zotero-e2e.md` 的真实鼠标与延迟观察流程。
- Dashboard 与 Synthesis 的跨边界 DTO 以 `src/shared/*WireContract.ts` 为唯一来源；页面重构不得改变宿主 action、snapshot 或消息语义。
- standalone graph/topic 入口仅组合所需区域，不得导入完整 hosted renderer；文案在 projection/render 阶段解析，Markdown 使用共享 sanitize profile。
- Synthesis surface 刷新失败必须保留对应 owner 已成功加载的内容与交互状态，错误诊断由 chrome 展示；仅无可用旧数据时显示错误占位符，切换标签后的 shell snapshot 不得充当该 surface 已加载的证据。
- Dashboard README 使用共享 Markdown renderer 的 document profile 和原始 baseFileUri；文档滚动位置属于页面本地状态，不得进入区域 signature 或触发宿主消息。
- 跨页面设计 token（控件色、字阶、间距、徽章）与共享模式（panel header、返回入口、空态、滚动工具类）以 `addon/content/shared/page-chrome.css` 为唯一来源；两页面不得再各自定义同名色值或另起私有别名层。
- 滚动所有权模型（详见 `page-chrome.css` 头部注释）：页面根与 `.main` 永不滚动；每个面板固定自己的页头/工具栏/筛选/分页区，并有且仅有一个主内容滚动区（Dashboard 使用 `.zs-scroll-region` 工具类，Synthesis 各 surface 以自身表格容器如 `.concept-table-wrap`、`.tags-table-wrap` 充当）；概念审阅面板、标签导入浮层等有界二级子面板（`max-height` 百分比 + `overflow:auto`）允许保留自身滚动，但不得承载主内容；禁止页级滚动容器内嵌 `max-height` 滚动区（Dashboard `.table-wrap` 的 320px 仅对区域外的独立滚动容器生效，区域内以 `max-height:none` 压平）、禁止 grid/flex 行数与子元素数不匹配、sticky 元素必须位于真实滚动容器内。二级视图（详情/文档页）页头左侧第一位固定为 `.zs-back-link` 返回入口。
- Synthesis Index 在选定库和 scope 内全局搜索及筛选，以每批 25 个来源串行扫描匹配父条目。每页最多展示 100 个匹配父条目，引用子行不占页容量。冷开先显示加载状态并优先发布首批摘要，当页加载与全局计数独立推进。底部图标分页支持首/前/后/末页和输入页码，总数未知时禁止末页与任意跳页。显式翻页成功后清空展开并回到顶部，保留筛选。读取失败保留成功内容，basis mismatch 由刷新从首页恢复。修改 Index 读取与失效时，按 [Index 分页与会话复用](docs/synthesis-layer/workbench-ui.md#index-paging-details-and-session-reuse) 核对 Host 游标和 Reference 数据提交边界。
- Index 会话 LRU 保存匹配目录和访问过的页（最多四个规范化 query、合计 8 MiB），绑定 library、service instance 与数据失效 revision，关闭页面后仍处理失效；重开回首页。同一工作台切换 tab 保留当前页、展开与滚动，扫描完成当前在途批次后暂停，返回从下一未消费 cursor 续读；隐藏区域暂停测量和 RAF。目录超过 2 MiB 时保留完整计数，通过有界重扫定位未缓存页，不截断结果。游标仅属于当前 runtime 扫描，不进入 LRU、不能重放；摘要和详情只按 source refs 读取，详情只合并引用与计数。
- Index 父条目和展开引用共用有界、逐行测量的虚拟窗口；分页追加、详情加载和折叠必须保留可见行锚点。库自定义列的 UI-only refresh 不得触发 Index 读取失效或 related-item echo 消费，普通宿主 refresh 保留数据语义。
- Synthesis Topic 以通过身份、路径与内容校验的 `current` 为唯一运行时权威。仅新路径缺失时迁移历史快照，旧文件原样保留。无效 `current` 使所属 Topic 不可用，其余 Topic 继续处理。变更旧库迁移、启动恢复或 Topic 读取时，按 [持久化与文件](docs/synthesis-layer/persistence-and-files.md#topic-canonical-directory-identity) 核对重试和发布边界。

# Workflow 执行结算硬约束

- 内置 Pi Skill Run 的漏交与错交在原请求内共用三次纠正机会，暂停、重开和压缩保留进度。纠正只开放原工作区公开文件操作和显式提交，仍须按冻结契约校验并单次封存。验收见 [Pi Skill Run 提交纠正](docs/dev/pi-runtime-acceptance.md#pi-skill-run-提交纠正验收)。

- 内置 Pi 的 Skill 目录只列项目注册表有效 ID 与 `SKILL.md` 顶层 YAML `description` 原文。每个 owner 独立激活，压缩、审批续接和重开后保留完整指令。包内读取经 `skill://` 校验清单和身份，Shell 显式绑定沿用执行审批与独占调度。不得用 ACP wrapper、放宽普通路径权限或给子代理继承包授权来实现。

- 内置 Agent 的 Skill 运行按输出契约识别结构化错误并保留结果文件。Provider 结算与 Workflow 写回回执独立，实时与历史视图均须呈现写回中或写回失败，不能仅凭 Provider 成功显示任务完成。

- [文献产物迁移](docs/components/literature-artifact-migration.md) 按父条目隔离写入和回执。替换附件验证通过前须保留旧附件记录和文件。单组失败或待修复后继续尝试独立候选，整批停止须有取消、宿主关闭、库不可写或回执不可持久化等共享条件的证据。

- 文献/研究包导出显式使用 `failurePolicy: "record_partial"`，以 payload、图片、笔记、附件和文献为局部失败单元；默认调用保留严格行为。恢复只改变导出副本，问题材料与报告纳入完整性清单且不参与正常受管导入。取消、任务超时、宿主关闭、目标写入失败和全局资源耗尽必须终止任务并保留旧目标；资源清理不得释放其它成功单元。

- 本地 JobQueue 只消费中立执行结果；SkillRunner 进度、失败分类与 canonical 结算由其 run domain 持有，经 runSeam 组合。结算通知必须在 JobRecord 的原始结果、状态和元数据可读之后发布；普通 job update 不得再次推导 canonical 事件。dispatch idle、远端终态与 Host apply 完成保持独立。

- SkillRunner 新任务仅在后端握手明确支持时启用 Host 回执 Adapter；原版按既有 REST 协议运行。修改受管任务结算、恢复或序列后继时，按[交付协议](docs/components/acp-skillrunner-parity.md#skillrunner-workflow-delivery)核对 run 身份、回执和工作区复用条件。

- Workflow 进度 toast 由 leaf scope 持有；关闭只终止 UI，结算仍由原执行域负责。进度回调只观察，异常不得改变业务结果。Zotero ZIP 写入必须使用原生异步队列，队列结束、校验和取消检查完成后才替换目标文件；失败保留旧目标。

# Workflow 图片准备硬约束

- Workflow 图片准备由 run scope 持有读取到 ref 登记的 30 秒总预算，转换只由单次固定 ChromeWorker 执行；不得依赖窗口 document。取消、scope disposal、插件关闭和超时必须结束在途调用并终止 worker，迟到结果不得登记 ref。图片准备与笔记事务的嵌入/落库所有权保持分离。
- Literature Score 雷达由同一图片 worker 从六维数据绘制为 PNG，再经 Broker 写入 note-child 图片附件；普通 apply、score-only 与直接 upsert 共用该路径。替换只清理当前笔记拥有的旧雷达，保留 payload 和其它图片；回归验证须检查图片引用与附件，不能只检查雷达容器标记。

# ACP 依赖准备硬约束

- ACP 依赖准备由 `src/modules/acp/skillRun/acpRuntimeDependencyPreparation.ts` 统一串行调度；只共享执行上下文相同的在途工作，任务启动前仍须验证。启动预热只消费有效 workflow/Skill catalog，使用 managed cwd 与 `--isolated --no-project`；动态 hook Skill 按需准备。修改取消、超时或预热生命周期时，须验证独立 waiter 取消、排队总预算、部分输出保留与有界关闭。

# 长驻 stdio 进程硬约束

- `src/platform/longLivedProcess.ts` 接收已解析的 executable、argv、cwd 与经过调用方整理的 environment，统一持有长驻子进程的 stdin/stdout/stderr、EOF、wait、termination 与证据；领域调用方不得把 ACP transport 当成通用进程接口。
- Zotero Windows 使用 `src/platform/windowsStdioBridgeService.ts` 管理单例 loopback broker，Linux/macOS 使用晚绑定 Mozilla Subprocess；插件运行时不得依赖 Node.js。stdout/stderr 必须分离且有界，stdin EOF 不等于终止进程。
- 断线、取消、超时或发出 kill 请求不能独自证明子进程已退出；缺少观察或等效证据时只能报告 unknown。Windows 新协议与 asset 改动必须用对应源码生成新二进制并在真实宿主验证，不能把旧二进制换名。

# ACP Transcript Projection硬约束

- ACP Chat / ACP Skills 的 transcript projection 不得假设后端已经正确整流 assistant message chunks；插件侧必须按协议语义维护稳定的 assistant text segment。
- `tool_call_update`、usage、status、workspace activity 等 side-channel update 不得作为 assistant message 的硬切分边界；新 `tool_call`、用户消息、plan/permission/user interaction、显式 turn boundary、request terminal 才能结束当前 assistant text segment。
- ACP transcript message coalescing 必须是协议/语义级通用逻辑，不得按 backend id、provider id、agent family、命令名或具体后端产品字符串做特判。
- ACP Chat 与 ACP Skills 共享同一类 transcript boundary 分类；新增或修改 session update kind 时必须同步审查两条路径的 message coalescing 行为。

# ACP 运行时选项硬约束

- Workflow 表单草稿先由 settings domain 合并并消费删除标记，再校验显式选项；Dashboard 保存、提交确认与执行上下文复用 `resolveWorkflowSettingsSubmission`。描述器保留显式值，运行默认值只用于显示和独立运行投影；合法 `false` 与 schema 空默认值不得被当成无法应用。外部 provider profile 不解释表单删除标记。

- 后端声明的 raw model id 与 reasoning 值按原样保存、传输和提交；不得推断、剥离、合并或折叠后缀（如 `@low`、`@high`、`:thinking`），不得由 model 派生 reasoning，也不得补默认 reasoning 值。`state.displayModels` 与 `state.rawModels` 可并存，但必须一一对应且取值相同。
- reasoning 只来自后端显式 reasoning 元数据（如 `thought_level`）。工作流表单切换 model/provider/mode 时，只保留新上下文仍有效的 reasoning；缺少对应缓存时禁用并保持未指定。
- mode、model、reasoning 未指定时不发送配置覆盖 RPC，保持 backend session 默认值。Workflow 选项页与提交窗口显示目录中有效的 current；model/mode 缺少有效 current 时显示目录首项。显示使用真实下拉项，只有主动选择才形成覆盖。
- Workflow 选项页与提交窗口的模型提供商属于 UI 选择态；字段值和模型目录使用同一投影。主动切换 ACP 或 SkillRunner 模型提供商时，从 backend 完整缓存筛选并选择该提供商目录首个模型。异步描述器只回写发起草稿，旧模型前缀不得覆盖有效的显式 SkillRunner 提供商。
- 显式选项无效或无法唯一解析时保留原值并报 `provider_profile_option_unavailable`；不回退到 current、首项或其它 variant，不自动迁移旧 profile。公共字段名不变，`acpModelId` 为完整 raw ID。
- 生效值只在 setter RPC 成功或后端权威 update 确认后提交；category 有 advertised config setter 时失败即失败，不切换 RPC 路径救场，缺该 category 才使用原生 model/mode RPC。启动期配置失败阻止首 prompt，且不进入输出 repair 或 result-file fallback。
- 后端拒绝配置时原样传播 `-32601`/`-32602`/`-32603`，`code`/`data`/`method`/`configId`/`value` 经既有 ACP diagnostics 与 `runtime-log.details` 脱敏保存，message 含后端 `data.details`；不得按 backend 标识或错误文案特判降级。
- live catalog 以 session 实时元数据为准；backend cache 只用于离线展示与提交前静态 membership 检查，不覆盖实时声明。
- 完整表单草稿中的 provider options 删除贯穿描述器、保存和执行。backend 选择记忆按 workflow 隔离，仅存于本次表单生命周期；切回时恢复有效的 provider/model/mode/reasoning，丢弃失效项并按该 backend 默认规则显示。首次切换清除旧 backend 专属值，通用设置按 schema retention 保留。
- ACP backend 缓存无对象或缓存 `status: unavailable` 属于缺失：提交窗口显示红色 `workflow-settings-acp-cache-missing`、禁用确认，并由窗口 host 确认入口阻断提交；缓存存在但 stale、超过 24 小时或时间戳缺失/无效属于过期：显示黄色 `workflow-settings-acp-cache-stale`，允许提交并继续校验显式值。Dashboard Workflow 选项页显示同色同提示，但仍可保存。成功探测的空目录不算缺失。
- 所选 model/mode 缺少 reasoning 元数据时只禁用 reasoning 字段并保持未指定，不阻止无 reasoning 提交。reasoning 缓存绑定完整 raw model、有效 mode、backend 配置身份和目录 revision；两处工作流表单仅在用户手动刷新时探测，打开表单及 backend/provider/model 切换都不探测。
- ACP 手动刷新在提交窗口内反馈成功或失败，避免 toast 和焦点抢占；刷新按钮在探测期间禁用、设置 `aria-busy="true"` 并持续显示运行文案，直到成功、失败或取消。刷新失败保留旧缓存和当前草稿。每表单手动刷新串行执行、总预算 60 秒，替换上下文和关闭取消，迟到响应不回写新草稿。
- 启动及恢复先应用 mode/model，再按更新后的实时目录校验 reasoning；不可用值保留原值及模型上下文并返回 provider_profile_option_unavailable。

# Synthesis Sidecar Runtime 生命周期硬约束

- Sidecar 异步结果必须同时绑定 supervisor generation 与当前 process session；每个 session 只领取一次失败处理并共享 teardown，领取后立即撤销 ready。迟到的 spawn、health、handshake、exit 与 stderr completion 仅可清理所属资源，不得修改替代 session、消费重试预算或安排启动。Workbench 已知非 ready 时暂停服务进度读取，未知状态的 unavailable 读取以 5 秒退避，ready 转换立即恢复，保留缓存与原观察期限。

- Synthesis 工作流请求结构以 `packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1` 为唯一来源；Skill 输出 Schema 由 `build:canonical-literature-validators` 生成。产物读取及 `{bundle, assets}` 转换属于工作流包，Host v12 只接收闭合 DTO 与 `WorkflowCallControl`。
- Topic resolver 写入与读取共用规范化逻辑，缺省选择器数组为空，patch 省略 resolver 时继承；Concept evidence 与 relations 按 contract-set 保留文本或结构化对象，关系文本不得推断为 Concept 身份。
- Topic 共享嵌套结构由 contract-set 持有，Skill 离线 Schema 由现有 materializer 展开；契约验证须包含非空生产产物经过 apply、重开及实际消费者的证据。新写入须在 promotion 前验证读取结构；历史 proposal 元数据和数字 confidence 保留原值并报告审阅诊断。
- 协议覆盖须分别报告入口、递归结构、TS/Rust 真实执行和工作流生产者；分母由生产 registry 与工作流调用推导。缺失、跳过、仅 mock 和未执行项目保留为 uncovered，全部闭合前不得报告 100%。

- `rust/synthesis-sidecar` 的生产运行时由 library target 持有；`main.rs` 只能保留 `worker` / `serve --config` CLI 适配，不得重新声明或组装 runtime module graph。
- `runtime_service::serve(&Path)` 是生产生命周期唯一入口，必须统一负责 config 读取、资源组装、listener bind、ready publication、运行期终止、500 ms 有界清理和 typed terminal result。
- discovery 原子发布是 sidecar ready commit；stdout listening 事件仅用于诊断。ready 之前的失败必须回滚已取得的 owner，ready 之后的所有生命周期终止必须进入同一清理路径并移除 discovery。
- `system.shutdown` 成功响应只表示停止请求已接受，必须先刷出响应再发布 stopping；进程退出才表示清理完成。父输入关闭与 authenticated shutdown 共用 reason-bearing stop signal。
- 正常停止原因可以合并；terminal result 形成前出现的第一个 lifecycle failure 必须成为 primary，后续 lifecycle/cleanup failure 只能作为 secondary issue，terminal result 形成后不得改变。
- `runtime_server_loop` 只能持有 loopback listener、active connections、socket interruption 与 handler drain，不得发布 discovery、停止 application/compute/transfer/background owner、关闭 storage 或汇总 process failure。
- capability dispatch 只接收字段私有的 request context；resource ownership 和显式清理顺序留在 `runtime_service`。background task 或 HTTP handler 未在共享 deadline 内退出时，不得关闭其仍可能引用的 repository/canonical storage。
- worker-pool 状态机测试必须使用 module 内私有 execution seam；真实 executable/protocol 证据走 process integration test。不得通过 `#[path]` 重编译生产 runtime 源码，也不得为测试扩大 production API。

# Citation Graph Application 硬约束

- 深读产物按可用数据嵌入 timeline 和 citation 子图；layout read 的 `allowStale` 默认关闭，深读显式启用后只使用当前 snapshot 与有限持久化坐标的交集及闭合边，保留 stale 状态，无坐标时省略；该只读路径不发起重算或补造坐标。
- 共享持久化布局在既有容量内按 library、shared external、single external 顺序覆盖节点；Workbench overview 保留来源度筛选，深读 neighborhood 显示 2 跳范围内全部有坐标的关联节点。展示模式必须贯通 standalone 首屏、筛选与 SVG fallback，不得按子图局部来源度再次丢弃库外节点。

- `CitationGraphApplication` 是 graph snapshot、basis-bound page/continuation/neighborhood、metrics/layout identity、私有 rebuild attempt 与 graph-specific persistence 的唯一 owner；runtime 只保留 wire DTO、Reference/Host facts 收集、public maintenance checkpoint 和跨域 Workbench projection。
- Citation Graph application 直接依赖本地 `RepositoryPort`，不得恢复 `CitationGraphRepositoryPort`、新增仅转发 repository 方法的 persistence trait，或向 runtime 暴露 repository record、SQLite owner、锁和 SQL。
- 每个 read view 只保存 graph/input/metrics basis；每次读取必须开启短 reader transaction 并重新校验 basis，不得跨调用持有 transaction。旧 cursor、旧 view 或变化后的 metrics identity 必须以 `basis_mismatch` 失败。
- 每次实际 rebuild dispatch 必须创建新的 opaque graph attempt。Public operation ID、retry key、predecessor、diagnostics storage 和 Host payload 不得进入 application seam；attempt 必须由 `finish_rebuild` 消费并在成功、收集失败、compute 失败、取消或 basis mismatch 时收敛。
- Graph rows/state、`citation-graph:library` ready basis 与私有 attempt terminal 必须在同一个 repository transaction 中提交或回滚。Host 读取、graph build、metrics 和 layout compute 不得持有 writer。
- 无参数 Citation Graph retry 只复用最近 failed attempt 的 Full/Incremental mode，随后按当前 cache、Reference 和 Host facts 重新规划。Canceled attempt 不属于 failed retry 来源；没有 failed mode 时，只有 missing/failed/stale cache 可形成当前工作，ready cache 必须返回 unavailable。

# Synthesis Public Maintenance Operation 硬约束

- `runtime_public_maintenance_operation` 是 public maintenance admission、dispatch、running/terminal transition、typed view/receipt、cancel/retry/continue 和 restart reconciliation 的唯一生命周期 owner；WebDAV surface 只负责 wire validation/encoding，production catalog 只提供已解析的不透明 maintenance route。
- durable insert winner 是 initial submit 与 retry successor 的 execution owner；`continuation_required -> queued` compare-and-set winner 是 continue 的 execution owner。非 winner 只能返回已存 view，不得 spawn worker、重复 Host effect 或发布 lifecycle event。
- durable admission 之后的 spawn failure 必须在同一个 operation 上形成 terminal receipt；不得留下无法继续的 accepted receipt，也不得通过新 operation 掩盖 post-commit failure。
- startup reconciliation 不得自动 replay 或 dispatch maintenance work。Public `pending` 必须转为 `continuation_required`；public `running` 必须以 `restart_external_effect_unknown` 失败；其它 stale `running` operation 保留通用 restart cancellation 语义。
- running cancel 是 cooperative `cancel_requested`，只能在 promotion checkpoint 形成 canceled terminal；pending cancel 可以直接 terminalize。Retry 必须创建由 predecessor operation ID 与 retry key 唯一确定的新 successor；continue 保持原 operation identity。
- `maintenance-started` 按 operation 只发布一次：initial/retry insert winner 发布，continue 不发布。所有 success、failure、cancel、timeout、spawn failure 与 restart classification 只能由 terminal compare-and-set winner 发布 `maintenance-terminal`；后续 trace 必须按 operation ID 解除 originating trace 的 active pin。
- maintenance interface 只返回 typed operation view/receipt，不得向 wire adapter、Workbench 或 Host observation 暴露 `OperationRecord`、持久化 basis 或 diagnostics storage 格式。分页缓存、Host receipt inference 和进程内事件不得成为 durable operation 正确性的事实源。

# Pi Synthesis 工具硬约束

- Pi 的 Synthesis 能力由 `piSynthesisToolCatalog.ts` 独立投影 canonical Client 和协议 payload schema，Conversation 与 Skill Run 共用；不得消费 Host Bridge registry/policy 或绕经 MCP。工具目录冻结保持离线，Client 仅在调用时解析。
- Synthesis 普通读取保持 50 KiB 上限和 canonical DTO；Topic context 显式文件交付、planning context JSON 与 filtered artifact 目录统一经 C08 owner 工作区发布。目录必须有界校验、私有 staging 和原子提交，保留相对路径与 manifest；Gateway 文件工具必须声明可信的 owner 输出资源键。
- Synthesis 维护工具只负责授权后的单次提交与 durable operation/call/turn 关联；受理不表示后台完成。状态通过 `synthesis.operation.get` 显式读取，不自动轮询、重试或重放，也不复用 Broker mutation observer。

# 内置 Pi Provider 执行硬约束

- Pi 工具自动审批默认关闭。Conversation 按会话保存并在新请求时读取；Skill Run 初始值从工作流提交选项 `autoApprovePiPermissions` 取得，独立于后续工作流设置变更，并可在该非终态任务的 Skill 运行界面中按单任务切换并持久化。审批仅作用于已通过系统策略检查的后续工具请求，不能替代全文采集授权、Local Network 连接授权或无人值守重启同意。
- MiniMax 中国区 Anthropic Messages 请求必须保留工具 Schema 中的本地引用及其定义。HTTP 失败详情只允许显示状态码、白名单错误类别、数字码与格式受限的请求标识，禁止透传服务端自由文本。

- Pi Skill Run 的全文采集授权来自已准入工作流的 `execution.zoteroHostAccess` 声明。每次采集和附件导入都要核对活跃任务；下载文件只可挂到同一授权下已确认的父条目。文献入库和附件导入各走既有 Gateway 写入审批。取消、删除、终态与关闭时撤销授权，重启后不得凭历史记录恢复授权。

- `src/modules/piProviderExecution.ts` 只接受 C03 已解析的冻结选择快照；每次调用仅读取该快照引用的加密凭据，显式无密钥的 OpenAI 兼容自定义端点在发请求前移除授权头。本地端点须先通过调用方的 Local Network 授权。
- Provider 响应正文、头、原生异常和密钥不得进入 `PiRuntime` 终态、Backend Manager 快照、页面消息或日志；失败只传项目自有的结构化码。连接测试须由用户动作触发，并按请求 ID 关联结果。
- 插件浏览器包只允许精确的 `provider-env.js → node:fs` 不可达导入 guard；其它 Node/Bun builtin 继续由浏览器构建拒绝。Provider 版本或导入图变动后，重跑构建和真实 Zotero 定向用例。
- ChatGPT 模型发现经 `piModelCatalog.ts` 使用所选注册查询官方 `/v1/models`；登录、用户切换注册或显式刷新触发网络，配置加载保持离线。发现事实按凭据身份隔离，删除与替换更新目录 revision 并拒绝迟到结果；上下文须有 SIWC 适用的可靠事实，缺失输出上限保持未知，由已知上下文约束输出预留。
- `piChatGPTAuth.ts` 持有 profile 稳定 host ID、独立注册、浏览器 PKCE 授权与每次授权的原生 loopback callback；ID token 经官方 JWKS 验签，并验证 issuer、audience、expiry、nonce 和 returning identity。活动注册的重复连接保留当前请求，实际 direct scope 与首次欢迎确认共同决定推理准入。
- 刷新按注册 single-flight，已发出轮换不因单个等待者取消而丢弃；凭据 CAS 与持久轮换标记阻止删除、替换、退出和 shutdown 后的迟到写入。退出协调最新 refresh token 的撤销，未证实的远端效果保持 unknown，本地清理与认证关闭共用既有 15 秒 shutdown deadline。
- ChatGPT 只经官方 OpenAI Responses 执行，`piChatGPTProvider.ts` 在 Pi payload/stream hooks 上持有 SIWC 最终 wire、工具命名空间和实际 terminal 证据；只有实际 `response.completed` 且结果校验成功才能交付工具批次。部分文本可见但不进入正常 context，用量保留 complete/partial/unknown，订阅价格保持未知。
- 订阅额度耗尽按注册持久暂停所有新推理；只有用户显式连接探测的一次实际 completed 请求能解除暂停，不调度计时探测或自动恢复任务。自动 503 重试只限输出前，最多两次，沿用原 turn deadline/lease，每次物理请求各自记录 canonical invocation；搜索和额度恢复探测不重试。
- 独立公共模型目录由 `piModelCatalog.ts` 持有 current/previous/seed、已采用 overlay、账户发现及发布串行；`piModelCatalogData.ts` 与其共享元数据模块 `src/shared/piModelMetadata.ts` 是插件与维护工具共同使用的归一化事实源。配置加载保持离线，公共 HTTP 使用实际 Runtime 版本、30 秒和 8 MiB 上限；自动检查按上次尝试计时，间隔四小时。
- 公共成功空快照替换整个公共目录；失败保留已采用数据。恢复先持久化再关闭自动更新，既有退休事实继续生效。overlay 只覆盖显式字段且不能放宽限制；源文件丢失时保留已采用声明，直到显式移除。账户事实按凭据身份隔离，身份替换及 shutdown 后的迟到结果不能发布。
- 连接目标由版本化 binding 持有，目录更新不得改变已保存连接的 API/端点或重新绑定凭据。原目标无法可靠迁移时保留配置、默认选择和凭据，以 `repairRequired` 阻止新 turn；既有已配置描述独立保留，不进入公共推荐目录。

# Pi Turn Preparation 硬约束

- 旧遍历结果只有在同一 turn 和 call 的迟到证据确认 `confirmed_none` 后才能作为失败工具结果进入新一轮上下文。保留原始未知回执，不重放操作。

- 每次 Pi 模型调用前由 `piTurnPreparation.ts` 从 C02 canonical transcript 的已选活动路径重建 context；同一 turn 的续调用沿用冻结的模型、工具和资源事实。C02 持有 transcript 与压缩 CAS，C07 持有工具合同。
- 压缩只在已结算的 durable 边界运行，保留完整语义单元和当前 turn 输入；摘要经 schema、覆盖范围、摘要输入和预算校验后，凭 revision 与 active leaf 提交。失败保留原路径。
- 普通模型与压缩调用前先持久化版本化 preparation record，只记录安全引用、摘要、版本和 token 统计；完整消息、凭据、授权头和用户文件绝对路径留在各自事实源或暂态 context 中。
- 每个 turn 的适用模型元数据在调用前冻结，canonical selection 仅保存安全事实及 binding revision，preparation 与 invocation 引用该记录。新 turn 重新校验 owner 上次实际选择；同一 turn 的工具续调用和自动压缩沿用冻结事实。
- 模型调用按 main/compaction/title 目的记录实际用量，费用仅按当次冻结费率估算；缺失用量或价格保持未知，聚合保留不完整状态。历史投影不得使用当前目录重算费用。

# Pi Skill Run 执行硬约束

- 启动恢复逐任务处理。运行中的任务缺少准备快照或无法解析模型时，保留原请求并记录恢复原因。已有执行结果但写回受阻时展示诊断，禁止提供取消、检查执行恢复或继续推理的操作。

- `piSkillRun.ts` 只由 Workflow 的 `builtin-pi` / `skillrunner.job.v1` admission 创建 owner。模式在 admission 固定；新 ACP 与 Pi 请求共享 `skillRunPreparation.ts` / `skillRunFinalizer.ts` v1，缺少版本的既有 ACP owner 保持 legacy。
- 成功必须通过独占、schema 有效的 `submit_skill_result` 单次封存；provider outcome、Workflow ApplyReceipt 与 terminal ack 各自持久化。取消不能覆盖封存结果，未知或未结算效果不得重放。
- `ask_user` 仅用于 Interactive，由共享 `userInteractionContract.ts` 定义多问题、owner 文件引用与 revision CAS；普通工具结算后才能发布等待。Interrupt 保持原 request 并暂停，继续仅接受文本。
- Pi LoopGuard 仅按重复工具批次熔断，跨等待、中断和续跑保留循环历史。模型调用和工具调用不设次数上限，独立工具有界并行，资源冲突串行。known-owner recovery 本身不调度 model/tool；只有此前 running 且安全检查点有效的 run 由 `piRuntimeLifecycle` 启动路径在后台 lane 自动续跑，启动发现、进程清理与回收门槛都由该生命周期持有。
- ChatGPT Skill Run 的无人值守重启还须具备默认关闭、绑定原任务和注册身份的 canonical 同意；启动前重新验证账户准入。Send、Workflow admission 和显式继续只授权当前连续执行，不能代替未来重启同意；账户身份变化须重新授权，未结算效果仍不得重放。

# Pi Runtime Lifecycle 硬约束

- Pi Runtime 的 canonical event callback 必须 await 并在失败时阻止后续模型/工具派发；终态写入失败仍须只交付一次安全失败结果。迟到的工具物理证据写入失败必须保留 unknown hold。Provider 物理重试与普通调用共用剩余执行时限，前次 terminal/usage 证据须先收敛。
- Conversation 与 Skill Run 审批产生的工具效果必须取得剩余预算 lease、关联取消信号并保留物理占用；长执行不得占用 owner 命令串行队列。拒绝审批本身不消耗执行槽。
- Pi owner 写事务只能在自身串行锁范围复用 canonical inspection，索引为可重建投影；默认尾页须同时满足条数/字节限制并保留最新可见记录。失败、取消和超时前已可见文本须以 incomplete-visible 保留并排除于正常模型上下文。
- `src/modules/piRuntimeLifecycle.ts` 统一协调进程准入、活动预算、维护串行与 shutdown deadline。前台与后台 lane 合计最多 12 个活动 turn、后台最多 10 个；lane 内保持 FIFO，控制操作绕过准入，嵌套 provider/tool 调用继承既有 lease 而不额外占槽。
- Pi 发布长测前按 [发布范围预检](docs/dev/pi-runtime-acceptance.md#发布范围预检) 运行 `--plan`。复用只限已发布且全量通过的基线，预检、聚合和发布协调使用同一基线目录。当前失败须保留，无法核验时按全量执行。

- Pi 性能告警按实际占槽显示：7–12 槽持续可见，回落到 6 槽时清除。满载后的请求排队等待所属 lane 的空槽。修改准入、告警或容量探针时，按 [Pi 实机验收](docs/dev/pi-runtime-acceptance.md) 区分构建硬上限与最终候选的六并发负载。
- Conversation 与 Interactive Skill Run 使用 foreground lane；Auto Skill Run（含显式继续）及安全启动续跑使用 background lane。模式在 admission 固定，所有续调用继承当前 turn 的 lease。
- 物理占用与逻辑结果分离：超时、取消或进程重启只有在执行器实际结算后才释放容量、资源 claim 与 owner 文件；进程重启不证明孤儿执行器已退出，物理占用 hold 阻止清理与按龄删除。
- 每个 owner 以 version 1 的 canonical `execution_checkpoint`（`turnId`、`budgetMs`、`activeMs`、`remainingMs`、`resumeEligible`）持久化活动预算；active 时间用单调时钟，不含排队、durable 等待与停机时间。Conversation 上限 2 小时，Skill Run 累积上限 8 小时，Workflow 只能下调不能上调；检查点先于容量释放提交、只为其所在 turn 说话，重启不补足预算。预算事实是 canonical 持久条目，与可重建的运行时状态缓存无关。
- 启动 inventory 取 canonical owner 目录与 registry 身份的并集，严格、有界、串行读取；全局枚举或记账失败时保持 Skill Run admission 关闭，单个 owner 损坏只隔离自身且其 reservation 继续计入。reservation barrier 在放行新 Skill Run 前按原始 submission/unit 身份恢复 Workflow 占用且不调用原 execute 回调。
- 恢复串行处理单个 owner：只自动修复 torn tail，committed 损坏原样保留；唯一自动调度是此前 running、安全检查点有效、效果已知且 reservation 已恢复的 Skill Run 由生命周期启动路径经后台 lane 续跑；其余 waiting/suspended/recovery 状态与 Conversation 都不调度 model/tool。无法证明的效果保持 unknown，迟到 Broker 证据以原 invocation 追加且每个 invocation 至多一次，不重写 started/unknown 事实；证据解析后 Conversation 与 Skill Run 都只经显式继续恢复。
- shutdown 先同步关闭准入与调度，所有 owner/executor/transport/audit 等待共享同一个 15 秒绝对 deadline；到期保留未证明的资源与 pending cleanup，迟到回调不得重开基础设施或改变已封存结果。
- 维护串行且不重叠：启动时先完成 recovery（含 unknown 对账）再执行首轮清理；之后每天一次的 daily maintenance 只跑 cleanup，不轮询 Broker/operation 状态。Conversation 不按龄删除；terminal 且 archived/removed 的 Skill Run 才在 30 天后清理，存在 execution、unknown/repair、receipt、apply 或物理占用 hold 时保留。删除先标记后移除，成功只在既有 SQLite 留下最小 deletion receipt，失败保留 `cleanup_pending` 幂等重试，外部目录与独立产物不受影响。

# Pi Zotero Mutation 硬约束

- `zoteroNativeToolCatalog.ts` 只投影审阅过的业务操作；`dryRun` 由 adapter 消费，模型不得提交 operation identity、revision、prepared resource 或 artifact storage wrapper。
- Gateway 的 domain preflight 必须在整个 batch 的 effect 前完成。审批绑定实际计划、当前对象事实和不可变附件快照；事实变化返回可继续的新 pending 请求，并保持原 source turn/call identity。拒绝不得执行。
- 附件 import/replace 只接受当前 owner 的普通 Workspace 文件，经 C08 私有 staging 和 canonical Broker 写入 managed storage。prepared 对象留在进程内，每个退出路径须清理或保留 cleanup pending。
- operation identity、生成的 Source Reference IDs 和完整 domain receipt 各在 canonical transcript 中保存一次；这些事实由 `piTurnPreparation.ts` 的非 context 分类排除。模型接收有界语义结果与 receipt identity，Gateway receipt 只引用 domain evidence；未知效果不得自动重放。

# Pi Settings Configuration 硬约束

- 内置 Agent 的连接、模型卡片、注册、来源和维护由独立 Zotero Agent 设置窗口编排；Backend Manager 仅持有固定后端摘要与打开入口。页面只依赖共享 wire contract，领域持久化仍归既有 owner。
- `piProviderConfiguration.ts` 的连接与模型卡片分别拥有稳定 ID，卡片显式引用连接，默认用途引用实际卡片 ID；新增与编辑模型的目标必须由 payload 明确区分，不能由对象 ID 是否命中某张卡片推断。
- 设置窗口的 Pi 动态导入必须置于 `__PI_RUNTIME_ENABLED__` 的可裁剪正向条件内；控制构建的插件入口图必须排除 Pi owner 和 SDK，惰性导入本身不构成构建排除证据。

# Agent 工具设计硬约束

- 内置工具、子代理可见工具及 MCP 工具的输入 Schema 应排除可表达的非法组合，按动作约束必填、互斥和范围。动态状态和跨字段业务规则由持有模块在产生效果前校验。检查模型实际收到的声明和调用路径。
- 说明须准确、精炼，交代用途、关键参数关系、前置条件、副作用及结果语义。共用规则集中说明，工具保留独立调用所需的信息。
- 失败须返回稳定错误码、可理解的具体原因和适用的纠正建议，区分未执行、执行失败和效果未知。只传递有界、安全的字段与约束，禁止透传凭据、原始异常和未审查的远端文本。已知原因不得展示为未知。外部 MCP 由接入层验证并处理错误。

# Pi MCP Tool Sources 硬约束

- 出站 MCP 源由 `piMcpSourceRegistry.ts` 保存 profile 配置；加密密钥只放在 `piCredentialStore.ts` 的 `mcp-source` 命名空间。保存源保持离线；每个 turn 由 `piMcpToolSources.ts` 发现已启用且已配置来源的工具，校验描述符、schema 与名称后冻结有界目录，源或描述符变化必须重新校验。
- HTTP 源使用官方 MCP v2 浏览器客户端，stdio 仅经 `PiMcpStdioTransport` 与 C09 长驻进程适配器；不得把 Node MCP stdio 客户端或旧版 SDK 导入插件包。Local Network 和明文私网端点先完成源级审批，跨 origin 重定向拒绝。
- 每个 Pi turn 的 MCP 工具必须经 C07 Gateway 冻结、分类、授权、调度和记录。已发送的工具调用不得自动重放；失联或超时只能报告未知效果。结果先归一化并有界化，再进入 transcript 或 receipt。

# Pi Brokered Web 硬约束

- Fake-IP 兼容默认关闭，所有内置 Web 和 HTTP MCP 请求共用同一开关。仅公网 HTTPS 域名解析到 `198.18.0.0/15` 且合成对端匹配本次 DNS 证据时适用，不能代替真实内网授权。

- `piOutboundNetworkPolicy.ts` 是 Web/MCP 出站地址分类的事实源；每次 DNS 的全部 A/AAAA、元数据、Local Network origin 和每次重定向都必须校验，实际 peer 证据缺失时失败关闭。匿名 fetch 不携带凭据、Cookie 或 Referer。
- `piBrokeredWebTools.ts` 只提供固定的 `web_search` / `web_fetch`；来源顺序、模型配置与凭据 revision 按 turn 冻结。每个来源只发送一次搜索；取消、策略/合同失败或未知效果停止 fallback，逐来源 started/terminal 事实由 canonical transcript 持久化。
- 原生 grounded search 使用官方 OpenAI 的 API-key / ChatGPT 配置与 Anthropic API-key 配置；ChatGPT 复用共享 SIWC stream 解析与有界官方 OpenAI 网络操作，Anthropic 固定官方 Messages API 和基础服务器搜索。每个来源只派发一次；没有实际 completed 搜索及引用证据不得报告成功，不得从答案猜测引用。
- curated MCP 调用前校验策展工具的描述符和 schema；Brave 启动前读取实际安装包 name/version。保存来源保持离线；用户显式测试仅执行指定的已保存来源，与启用状态和 turn 回退链独立，启用或顺序变化保留适用证据，目标、认证或模型身份变化使证据失效。Web 结果始终是 `external_untrusted` 数据，正文和投影有界，密钥、头与原生异常不得进入回执。

# Pi Trusted Native Execution 硬约束

- `src/modules/piTrustedNativeExecution.ts` 持有内置 Pi 文件、搜索、Shell 与 owner managed-file 语义；工具定义经 C07 Gateway 冻结，异步 canonical 路径分类必须在策略判定和调度前完成，执行前重新核验。路径身份无法证明时隐藏受影响工具。
- Restricted Broker 只在进程内读取已验证的 Workspace Scope，不能触及 owner 私有目录或启动子进程。Windows 路径必须检查每段原始 reparse 属性，不能依赖 `nsIFile.isSymlink()`。
- Native Shell 使用 Mozilla Subprocess 的替换环境、固定的安全 PATH、owner HOME/TEMP 和有界输出/超时；无法证明停止时报告 `unknown`，不得自动重放。不得用继承宿主环境的通用长时进程适配器执行 Agent Shell。
- owner managed-file manifest 原子提交，只持久化源身份摘要、revision 摘要、大小、复制时 SHA-256 与受管文件名，不持久化源路径；同源同指纹复用受管副本，源改变时保留旧代。生成输出按文件、调用和 owner 配额提交。

# Pi 检索工具所有权硬约束

- 内置 Pi 目录的三个检索工具所有权固定：`library.search_items`（`zotero_library_search_items`）由 Native 目录调用 Broker `library.searchItems`；`synthesis.search_evidence`（`zotero_synthesis_search_evidence`）与 `topics.search`（`zotero_topics_search`）由独立 Synthesis 目录调用 Client `searchEvidence` 与 `topics.search`。两类目录独立组合，冻结目录时不解析 Synthesis Client 或启动 sidecar。
- 三个检索工具声明 `bounded-read`，复用 canonical protocol schema 本地化导出，原样透出 canonical 状态、coverage、issues 与 opaque cursor；不缓存、不自动重试、不转换游标、不暴露源路径，超限走既有 `resource_limited`。
- 列表、readiness audit 与遍历的枚举输入是 `filter`；`query` 只属于独立检索契约，两者不得互相别名或转换。

# Pi Conversation 接线约束

- `src/modules/piConversation.ts` 组合 owner、Provider、Preparation、Gateway 与受管资源；canonical JSONL 持有完整历史，SQLite 只投影可重建的标量。每次模型调用从已选路径准备，同一 turn 的模型、工具和资源冻结。
- Pi 导航仅向前台 interactive Conversation 投影，经 Gateway 的 foreground descriptor 与 single-per-batch 约束准入；同批多个导航全部拒绝，独立读调用仍可执行。来源窗口授权由 Workspace router 捕获并随原 turn 保留至续审批，窗口、文档、source 或 owner 切换后永久失效；新 turn 重新绑定，授权不进入模型或持久化事实。
- 共享 composer 以 owner 的 `sendAdmissionRevision` 增长确认持久化接纳；发送前检查、取消或失败必须保留未接纳草稿。取消抑制迟到模型文本，同时保留已结算的工具结果与 receipt；无法提交历史或证明工具效应时进入 `recovery_required`，不能自动重放。
- Conversation 用户文件经有界分块读取形成不可变 managed ref，原路径留在暂态输入；配额计算不能在扫描不完整时报告成功。标题独立调用仅使用有界首条输入与资源显示事实，归档允许结果写回，手动 rename 与删除通过 revision/generation 拒绝迟到结果。
- `src/shared/assistantWorkspaceSourceRegistry.ts` 是 lane/source 描述符事实源；每个 Workspace 窗口在内存中记住 lane 及各 lane 的 source。Pi UI 使用现有 publication 与区域 renderer，owner-first/page-first 和非 transcript DOM identity 约束保持有效。

# Pi Runtime Audit 与诊断导出硬约束

- `src/shared/piFailureContract.ts` 是失败分类与严重度的唯一事实源。一次观察只产生一个 `PiFailureCore`，由持有模块写入自己的 canonical transcript；上层只引用同一个 `failureId`，不得重新分类或复述原因。未登记的 code 按 `error` / `execution` / 不可重试处理，不得降级为 info。
- `src/modules/piRuntimeAudit.ts` 是唯一审计 sink。生产者只提供 operation、origin、owner 和结构化属性，tier、severity、允许来源与允许属性由模块内单一 operation 表决定；`failureCode` 只参与 severity 查询，canonical 失败正文不得进入审计。
- 每个事实只在其事实持有模块记录一次，且在对应 canonical 提交之后入队；传播层和 UI 不得重复记录。带 `PiOwnerRef` 的事实写入该 owner 受管 Workspace 的 `runtime-audit/audit.ndjson`，无 owner 的事实进入既有 Runtime Log 保留策略。
- Conversation 的审计根为 `<ownerDir>/workspace`；Skill Run 的审计根只能来自其 canonical `skill_run_workspace` / `skill_run_prepared` 条目，不得接受调用方传入的工作区路径。
- 存储与队列上限是模块常量，仅测试重置可覆盖：单 owner 64 MiB / 50,000 条 / 单条 64 KiB，待写队列 1 MiB 或 1,000 条，导出未压缩 96 MiB。达到上限原子压缩到两个目标的 75%，并记录 gap。溢出、超大条目和写失败只累加有界 gap 计数，`record` 不得向执行抛错。
- 审计在既有 Native owner 配额锁下写入，并可通过模块私有回调仅回收审计数据；不得删除 canonical 或业务数据。缺少配额证据时以 gap 失败审计接纳。
- `exportDiagnostics(scope, targetPath)` 只写用户选定路径，并复用既有原子 ZIP writer。owner 范围含该 owner 审计加按关联身份与时间窗筛选的全局日志；global 范围只含无 owner 的事实与日志，且不扫描任何 owner 目录。导出经队列 barrier 与日志快照后基于临时副本组装，不持有 owner 执行；超预算时优先保留 manifest、结构化失败与完整性信息，先裁全局日志再裁 owner 审计，且不得裁剪来源。
- 审计模块以返回值报告失败而不抛错。用户触发的导出必须把失败交回所属界面的既有本地错误通道：Pi Conversation 走 composer 错误，Pi Skill Run 只走 surface notice，不得进入 coordinator 或运行终态；Zotero Agent 设置走诊断维护分区。三者都不得改变运行的终态结果。
- 导出入口只有两处：所选 Pi owner 的 Details drawer（scoped）与独立 Zotero Agent 设置的诊断维护分区（global）。保存路径由宿主 picker 决定，取消选路径不执行导出也不发布结果；导出绑定动作到达时捕获的 owner，picker 打开期间切换选择不得改写目标。入口是普通详情按钮，不新增 managed region，transcript、loading 与 streaming 更新仍须保持其它 region 的 DOM identity。
- 诊断保持被动：不得新增 health 面板、定时巡检、主动探针、存活端点或后台导出。Diagnostic Mode 与 `PI_RUNTIME_AUDIT_DEBUG_ENABLED` 只放宽记录时刻的 tier 准入，不调度任何动作。

# Pi 故障诊断与用户可见性硬约束

- `src/shared/piFailureContract.ts` 的 `PiFailureEvidence` 只保存白名单有界结构化事实，包括可选 `cause`（固定联合）、`parameter`、`providerErrorCode`、`providerErrorType`、`requestId`、`toolName` 及既有 `stage` / `exceptionType` / `httpStatus` / `capability` / `invocationId`；捕获、canonical 写入、投影和展示前均经 `safePiFailureEvidence`。未知或畸形值丢弃；provider 正文、头、异常消息、提示词、工具载荷、路径、凭据和自由文本不得进入证据或用户主文案。`evidence.cause` 是项目白名单标签，不是原生异常 cause 链。
- `src/modules/piFailurePresentation.ts` 是用户可见解释的唯一事实源。`presentPiFailure(code, evidence?, legacyHttp?)` 返回全本地化的 `{ title, reason, suggestion, technicalDetails, summary }`；`summary` 包含用户原因与建议，不得包含失败码、provider 错误码/类型、请求 ID、调用 ID 或旧文本；技术标识只能在 `technicalDetails`、详情或诊断视图展示。`piFailureSummary(code, legacyHttp?, evidence?)` 保持既有两参调用兼容。
- 每次物理模型尝试只归属自己的 `invocationId` 与证据；开始重试前清空前次证据，前次尝试以自身调用证据结算。重试成功不得产生最终 failure 或 `failureId`；只有最终观察到的失败提交唯一 `failure_observed` 核心与 `failureId`，同一失败重复结算复用该身份，新的不同失败获得新身份。
- Conversation、Skill Run、transcript 终态、Dashboard Built-in Agent 行/详情/时间线及诊断复制必须共用同一解释契约，普通模式直接呈现本地化原因与建议，不得各自维护码表或注入原始 provider 文案。历史记录缺少证据或 `failureId` 时走兼容呈现，不迁移、不补造身份；未知 code 显示无法识别并建议查看详情，旧 `httpFailure` 仅可恢复有界 `HTTP 4xx/5xx` 前缀。
- Provider 失败、工具失败和 Workflow 写回回执是独立事实与展示轴。工具失败经后续成功恢复时保留历史观察但不否定成功结果；写回失败只更新写回状态与本地化解释，不得改写 provider 终态或 `failureId`；provider 失败不得显示为写回失败或完成。
- 故障和重试更新只更新所属 owner 状态、transcript 行、详情区域或 Dashboard 受影响行；不得进入无关 chrome/region 的 signature，不得清空或重建 transcript 窗口、抽屉、Dashboard 筛选、分页、滚动和其他 surface。技术详情只在既有详情或诊断入口展开。
- 该能力必须在普通模式且不依赖 Diagnostic Mode 的前提下通过 Zotero 7、9、10、11 验收，覆盖安全证据、历史兼容、工具恢复、写回独立和 DOM identity；未实际运行的宿主或检查必须保留为未完成，不得用 Node-only 或单宿主结果替代。

# Workflow Host Runtime Adaptation硬约束

- `src/modules/runtimePersistence.ts` 是跨运行时文件系统 adapter 选择的唯一事实源；Workflow Host、输入物化、图片准备、附件导入等模块不得自行选择 `IOUtils`、`OS.File`、Node filesystem 或 Components stream。
- Workflow Host runtime adapter 必须按调用晚绑定；不得因 `createWorkflowHostApi()` 缓存 projection 而缓存运行时 global、picker window 或 filesystem adapter。
- `src/workflows/hostApi.ts` 只负责 Workflow Host API v12 的显式组合与投影；输入物化、文件选择、图片准备、stored attachment import 和 archive 的内部 adapter 不得泄漏为公共 host 成员。
- `attachments.create` 的 stored-file companion 路径与源文件必须在创建 Zotero attachment 前完成校验与 managed staging；创建后的复制或清理失败必须尝试删除新 attachment，并保留原始失败为主错误。
- Research Bundle materialization 按 note 顺序串行暂存 note 及其图片；任一步失败后不得继续启动兄弟 stage，cleanup 失败只写独立 diagnostic，原始业务错误与 code 仍作为主错误返回。
- `runtimeFileTransfer` 的 XPC 读取失败或复制取消由原生 `onStopRequest` 统一结算并释放传输槽；该回调显式关闭 source input 及读侧 input stream，复制侧 output sink 由原生 copier 关闭，cancel 抛错时只关闭 pipe/sink 请求终止而不提前结算；启动失败先关闭已取得的流，重复取消和迟到回调只能结算一次。

# Attachment File Lifecycle硬约束

- 附件入口、准备 ownership、临时清理保护、工作流 source-adjacent 覆盖和原生文件同步语义以 `docs/components/attachment-file-lifecycle.md` 为准；讨论或修改这些路径时必须先读该文档。
- 普通文件附件创建为 stored file；URL 来源支持下载保存的 `stored_url` 与保留网址的 `linked_url`，不创建 `linked_file`。Note image 与 note payload 使用独立生命周期。
- 旧 #57 linked 文件不会自动迁移；缺失文件先找回并用 Zotero 原生定位操作关联，再通过 **Tools → Manage Attachments → Convert Linked Files to Stored Files…** 转换，不提供直接改库或擦除数据的脚本。

# Zotero Host Capability Broker硬约束

- 原生授权全文由 Broker acquisition owner 持有；认证配置属于 profile，页面／目标／下载属于 live task grant。普通 release、任务终态和插件清理不得注销持久认证；显式本机退出须先关闭页面并等待已取消传输收敛，再仅清理所属原生上下文。
- acquisition grant 与写入自动批准独立，任务身份必须由 Host 创建并绑定；临时断线不等于任务终态，重启不得重放页面或下载。机构文件仅可由同任务导入其已确认 parent 的子附件，远程文件读取须在源读取前拒绝；canonical replay 先于临时文件准备，下载 ready 不等于附件提交。
- 授权下载走原生文件通道，解析仅在明确大小上限和可终止 Worker deadline 下使用整文件缓冲。literature-search-ingest 主 Agent 持有 core／acquisition／attachment 回执；applyResult 只根据已确认成果和当前可用 PDF 投影状态，不执行后置下载。

- 七项 navigation 必须使用 request admission 捕获的可信窗口，effect 前重新验证；缺失/失效即失败，不能退回 ambient window。Library selection 验证 exact target，Reader location 只向 captured window 的 built-in tab 提交。effect 开始后的取消不回滚、不报告无副作用取消、不自动重放；interactive scope 免逐次审批，automated/invalid scope 在审批路由前拒绝。
- `ZoteroNavigationCallControl.onEffectStarted` 是 Broker 首次 UI effect 前的同步可信通知，通知前必须再次核验取消与同一窗口。Pi catalog 只据此区分 pre-effect 与 unknown，成功依 Broker 声明的完成边界；不得复制树选择、Reader 或原生打开语义。
- Reader 冷初始化使用 captured window 自有 tab 与原生 existing-tab 路径；tab identity 仅属私有兼容实现，打开前跨主窗口校验唯一性并禁用全局 Reader 复用。预建 tab 已是 UI effect，初始化失败不得自动重试或关闭别窗 tab 来补偿。
- Ingest identity 候选由原生 Search 编译 SQL 合并去重后在源端 LIMIT 26，超过 25 整体拒绝。最终 identity/revision 检查与 metadata create 共用一个 Host slice 和原生 transaction；已审批 identity 变化必须 stale/conflict，不能隐式改成复用。网络、文件准备与审批保持槽外，事务内不得嵌套 saveTx；该保证不覆盖绕过 Broker/原生事务的裸宿主 writer。
- Canonical mutation 的 scope/operationId/kind/semantic digest admission 与终态证据由 `zoteroHostMutationAuthority.ts` 和 `pluginStateStore.ts` 的 SQLite 记录持有；仅 durable insert winner 执行。重放先于资源准备，重启遗留 started 归 unknown，普通终态证据保留 30 天后只清 evidence，永久保留 identity binding；unknown/repair_required 不按龄删除。
- 所有写入先做无副作用 preflight，私有 prepared plan 绑定范围、revision/state 和文件事实；审批等待后重新准备，digest 变化须重新审批，native slice 写入前再校验。公共 DTO 不接受 expectedRevision/token/path/fileId 写入授权；Bridge 文件 handle 仅在 adapter 转为私有 prepared-file。
- Bridge/MCP/CLI 共用 profile-local host-bridge mutation scope，通过 `mutation.get_operation` 观察 canonical 证据；通用 HTTP operation store 不得抢占或重放 canonical mutation。Workflow 仅显式投影 `mutations.getOperation`，不得暴露 handlers 或 native mutation executor。
- Selection 必须经 Broker 精确分页完成一次获取后锁定有序 canonical facts；分页 basis 变化使整次获取失败，不得混合页或自动重采样。Workflow settings/preparation/execute 共用锁定输入，显式与 durable 输入只接受完整 portable refs；promotion、去重和来源优先级仅属于命名 task selector。选择与任务 DTO 不携带 native ID 或路径，上传路径仅从最终 canonical attachment file descriptor 获取。
- `src/modules/zoteroHostCapabilityBroker.ts` 中的 `ZoteroHostCapabilityBroker` 是 Zotero host capability 语义的唯一事实源；`WorkflowHostApi`、Host Bridge 与 MCP 是独立 projection，不得反向成为 broker 定义来源。
- Managed Note 语义固定为 custom、conversation-note、digest、references、citation-analysis、literature-score 六类；完整 detail、canonical payload、provenance、health 与 derived projection 由 Broker owner 统一提供。
- Managed parent-set 带图写入只复用 note image slot/binding 校验，不施加普通笔记 50,000 字符输入限额；最终含图片和 source markers 的 planned content 仍须满足 managed content/payload/envelope 字节预算，超限在 mutation 前返回 `resource_limited` 并保留旧笔记。
- Managed note 私有 `readForTransfer` 只投影普通 `kind/ref/revision` 或 managed `kind/ref/revision/noteKind/payload/provenance`，不派生公开详情 Markdown；公开 `library.getNoteDetail` 保持 1 MiB 上限。
- paired References/Citation 与 migration parent-set 通过 Broker 私有 writer 一次提交 identity/receipt；canonical verify 后的 legacy cleanup 是同一 authority operation 的 required tail，失败保留 canonical 结果并进入 repair_required。
- library migration 仅由 Dashboard-local service 持有 scan/apply/stop/continue 生命周期；普通 Import UI 只对已确认的 recognized legacy 使用私有 converter，canonical 输入走普通 writer。同步和协作异步转换必须共享同一语义步骤；启动 onboarding 只读扫描 personal library，以 addon version、migration definition version、library ID 共同绑定成功 marker，失败或中断留待下次启动重试；不得自动 apply，必须等待既有 operation/review preview 结束，Later 的人工入口是 Dashboard → Migrations。
- Source Reference ID 由 producer/authoring runtime 生成并由 contract-set 保留；basis 由 canonical artifact owner 重算，DOI、标题、作者、年份、内容 hash 或 Synthesis ID 不得推测迁移目标身份。
- broker 公共输入只接受 portable JSON refs，公共 DTO 只允许 strict JSON 值；raw `Zotero.Item` / `Zotero.Collection` 仅可由 `src/workflows/hostApi.ts` 在 Workflow Host API v12 adapter 内归一化。
- `WorkflowHostApi` 必须通过 member-level `Pick` 和显式对象字面量投影 broker；不得传播整个 broker domain，不得使用 spread、proxy、运行时 capability catalog 或隐式成员继承。
- broker 不负责 authorization、permission、exposure、noninteractive policy、transport 或 remote locality；这些规则属于 Host Bridge/MCP adapter。
- Host Bridge 是 attachment remote locality 的唯一 adapter。`library.get_item_attachments` 与 operation-specific mutation 的 attachment 输出必须共用同一投影，删除本地 `path`，只返回 opaque file handle 或 unavailable；MCP 必须复用 Host Bridge handler，不得另建路径策略。
- broker 失败统一使用 `ZoteroHostCapabilityError` 的稳定 `code`、`retryable` 和 strict-JSON `details`；不得把 raw ref、native cause 或宿主对象放入错误详情。
- broker 测试替身必须完整且 fail-closed；不得用 partial object、`as any` 或默认真实 Zotero runtime 掩盖未配置能力。
- Broker 普通列表读取必须从源头分页，默认 25、最大 100，仅物化当前页；单个目标读取失败必须使整页失败。payload 扫描保留全部候选，`total: null` 和空非末页不能作为完成依据。
- Library list、traversal 与 readiness 的字面文本条件统一为可选 `filter`，省略、空字符串或纯空白均不施加文本条件；完成证据绑定规范化条件。`library.search_items` 的搜索输入为 `query`，CLI `--query` 是 JSON 容器参数；snapshot 保持无文本过滤的固定集合契约。
- Evidence search 的匹配、排序、分段和结果游标由 Rust `EvidenceSearchApplication` 持有；Library 与 Topic 检索复用 `lexical_search.rs`，不得增加 TypeScript matcher。Broker 私有 evidence source control 持有来源资格、范围、版本和读取，reverse-Host 与 `libraryAdapter.ts` 只运输其事实；公共入口仅为 `SynthesisClient.searchEvidence` 及显式 Workflow、Bridge、MCP、CLI 投影。
- Library / Evidence search 共用 Broker 范围解析：显式库优先，其次集合所属库，最后唯一当前库；完整 itemRefs 去重后与库范围取交集，明确空集保持为空。scoped reverse-Host 在来源读取前授权集合派生的库；续页使用捕获范围。
- Library item search 的公共语义与续页由 Broker `library.searchItems` 持有；私有 `library.lexical.execute` 只复用 Rust lexical 执行，不进入公共 `SynthesisClient`。续页冻结查询、已解析范围、来源版本、顺序与结果上限；页大小可调整，basis 变化或过期必须失败，不得重新执行检索。来源复验按一次请求去重并有界；reverse-Host 必须保留 Broker 的冲突与资源上限错误。
- Topic search 由现有 Rust Topic application 持有，读取 canonical current root 的完整成员与内容事实；章节从 canonical `TopicArtifact` 派生，optional `comparison_matrix` 不进入必需章节集合。游标冻结全部已扫描候选的 manifest/artifact/content basis，包括非匹配项；续页有界重验全部成员与 basis，失效即 typed stale/expired，不能重跑词法匹配。无法建立完整 basis 时返回 limited/null total 且不发游标；Workflow、Bridge、MCP、CLI 只显式投影 grouped `topics.search`，context 保留既有 owner。
- Evidence passage 与独立 context 必须在同次请求内重新验证 source version、范围和 UTF-16 location；Markdown 版本与内容来自同一次 runtimePersistence 字节读取，analysis 使用 canonical JSON 原文的 JSON Pointer 与 UTF-16 区间。预算耗尽报告 limited 与 null total；续页绑定已捕获范围和源清单，变化后必须失败。
- 所有 Broker 实例共享进程级 FIFO Host 短片段 admission；native 循环至多 100 items 或 50 ms 后释放，取消或超时不能在底层 Host 工作 settle 前释放槽。网络、文件、callback 与 detached DTO 运算在槽外；MCP 只持有九个并发请求的 admission。

# Synthesis Retrieval 所有权约束

- `RetrievalApplication` 持有本机派生向量、来源组、staging 和 publication；直接复用 `RepositoryPort` 的短事务。Host 持有 embedding 网络与加密凭据，source owner 持有当前内容、版本与原始 UTF-16 定位；网络、来源读取和评分在 writer 之外执行。
- 检索先取当前 hard scope，再从原始 float32 向量以顺序 float64 累加计算 cosine。文献按最佳片段聚合，等词法相关性共享融合贡献；分页冻结实际 method、来源与 publication basis，续页不重新编码。
- build/rebuild/update/cleanup 复用 public maintenance 的 durable winner、checkpoint 和恢复语义。完整重建发布前暂停语义检索；增量只暂停变化来源组。发布后 cleanup/Discovery 问题独立记录，不能撤销成功 publication；启动和普通读取不 dispatch 索引工作。
- 修改向量索引的来源扫描、续页或发布时，遵循 [向量检索规格](openspec/specs/synthesis-vector-retrieval/spec.md) 的来源校验和发布契约。
- Home 配置和论文相似推荐为 Workbench 私有投影；凭据不进入快照。相似材料依次使用 metadata 摘要、已有 structured digest overview、标题弱材料；索引与推荐不生成缺失摘要。Discovery 只产生候选，提交时复核 Topic、来源和用户决策；实际采用由 Topic apply 持有。

# 发布流程硬约束

- Host Bridge 发布只能由 Agent 在版本、release set、本地门禁和用户授权明确后，通过 `npm run release:host-bridge:dispatch` 显式触发；普通 `main` push 和 CI 不得触发发布。
- Host Bridge CLI 七平台预构建只能以内容寻址集合发布到 `host-bridge-cli-prebuilds` 分支，不得创建 GitHub Release 充当预构建仓。
- Host Bridge stable/dev 的版本计数、release-set 与完成 receipt 独立；stable 仅从 `main` 发布，dev 仅从 `dev` 发布。双轨发布、准备和恢复先读取 `host-bridge-release-pipeline` Skill；CLI 版本改变时须取得对应版本的七平台预构建，不能仅修改清单提升频道。
- Host Bridge workflow、校验、receipt、同步和恢复脚本不得进入 CLI build fingerprint；构建身份仅由 CLI 源码、Cargo 输入和 build recipe 决定。
- Host Bridge 完成条件是所选频道的三表面远端验证、可变指针推进、complete receipt 和对应源码分支 finalize 全部成功。
- GitHub `main`、GitHub tag/release 与 GitHub content feed 是正式发布的唯一事实源。插件发布、构建预检和 Host Bridge release receipt 独立于镜像状态。
- 内容包发布自动分发到 `src/shared/contentPackageSources.ts` 中已验收且获准启用的镜像。只更新选中频道，匿名校验附件后再发布订阅；部分失败保留已成功结果并报告未完成。启用条件与恢复见 `docs/dev/content-package-mirrors.md`。
- 独立的 `npm run sync:gitee-release` 仅在用户单独明确要求时运行，不与内容包工作流并行。
- Gitee 同步必须复用 GitHub 已发布的插件和 content package 原始字节，不得为 Gitee 重新构建产物、修改版本、创建修复提交或重新触发正式发布流程。
- content package 的 GitHub release asset 是不可变产物：同名同版本仅允许复用 SHA-256 一致的文件；内容不同必须提升 content package 版本。
