# Pi Runtime 候选验收

C20 的验收依据是 [#26](https://github.com/leike0813/zotero-agents/issues/26#issuecomment-5551922404)，完整升级候选按 [#58](https://github.com/leike0813/zotero-agents/issues/58) 和 [#68 交接决议](https://github.com/leike0813/zotero-agents/issues/68#issuecomment-5967268824) 收集。矩阵目标只读取 `tests/zotero/compatibility-matrix.json`。当前工作树中的开发运行可定位问题；正式证据必须绑定 clean commit、正式 XPI SHA-256、宿主和测试配置。

## Zotero 11 验收

在 Linux 和 Windows 的 11.0.1 上分别收集当前候选的安装、重开、Conversation、Skill Run、失败提示与写回证据。打开两个库标签，在流式回复中切换并关闭一个标签，确认草稿、已提交回声、阅读位置和审批仍归原会话。使用 `zotero-11-linux-x64` 或 `zotero-11-windows-x64` 选择 acceptance 目标。旧版实机记录不能替代这些检查。

## Pi SDK 升级阶段

`upgrade-builtin-pi-runtime` 的历史基线固定 core/ai 为 1.0.0。当前开发候选把 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai` 精确升级到 1.11.0；候选身份以根 `package.json` 和 lockfile 为准，且仍须完成下述 clean XPI 验收。模型目录 seed 独立于 SDK 版本管理，升级不得隐式重建 seed、清除用户目录缓存或改变浏览器运行边界。Runtime 的每次 `prepareRequest` 返回完整归一化消息与执行工具，`finishTurn` 按项目等待、未知效果和取消状态结束循环；估算器使用 Pi AI 的完整指令、工具声明与消息。历史冻结选择不改写。模型目录独立更新由 `decouple-builtin-pi-model-catalog` 实现；`replace-builtin-pi-codex-auth-with-chatgpt` 实现 ChatGPT 注册、官方 Responses 与共享原生搜索接入，其真实账号证据必须按下文单独验收。

三个实施 change 已归档；阶段验证见 `openspec/changes/archive/` 下各 change 的 `verification.md`，不得据此完成 C20。当前完整候选声明为 core/ai 1.11.0、独立目录和 SIWC，并纳入两个 owner 的原生 subagent 工具。旧阶段及旧版本工件保留原身份，不能重新标记为当前候选的通过证据。

2026-12-25 的[开发验证记录](../../openspec/changes/archive/2026-12-25-upgrade-builtin-pi-sdk-to-1-11/tasks.md)绑定 Pi 1.11.0、开发包摘要和 Windows 定向宿主结果。[C20 关闭记录](../../openspec/changes/archive/2026-12-25-verify-builtin-pi-runtime-release/verification.md)保留未通过结论及缺证项。用户确认的 ChatGPT 订阅和实机模型请求只计入实际验证范围。正式发布前仍须按下文对同一干净候选采集完整证据。

Windows 7.0.32、9.0.6、10.0.1 的升级阶段 core 准入各为 74 pass，证据保留于 `.scaffold/pi-upgrade/windows-evidence/`。macOS 10 x64/arm64 保持 missing / nonblocking visibility。Windows 的 `ZOTERO_TEST_ENTRY` 须使用正斜杠路径，例如 `(Join-Path $env:TEMP 'pi-upgrade-20261003-windows').Replace('\','/')`；反斜杠会使 scaffold 的 glob 漏收入口，只有 host-facts 的通过不能计入 Pi 准入。本机矩阵缓存使用 `D:/Workspace/Artifact/Zotero-Skills/zotero-hosts-cache`，其中 Zotero 10 是矩阵固定的 10.0.1；手工实机树中的 10.0.2 不替代它。

定向 core 用例可经现有 `ZOTERO_TEST_ENTRY` 覆盖入口组合：276 Runtime、278 Provider configuration、280 Provider execution、281 Preparation。临时入口放在非隐藏目录，使用这些现有文件的绝对 import；worker 自动附加 compatibility probe。检查日志确实执行 Pi 用例，不能把只有 host-facts 的通过当成 SDK 验证。某个未提交原型依赖临时工作区未映射的目录时，保留原型与失败尝试，使用入口覆盖隔离本次用例。完整 owner 行为仍使用现有 `tests/zotero/e2e/full` 和 compatibility worker，并先 prepare 当前源码编译的 Synthesis sidecar。

## Pi 子代理文件授权验收

- 默认只读任务省略 `scope`。分别用 `tools: ["read"]` 和 `tools: []` 配合 `mode: "readonly"`、`scope.temporary: true`，验证派发前返回 `readonly_write_scope`、冲突字段和去掉 `scope` 的建议。前者只开放读取工具，后者禁用全部工具。两种设置都不能授予写入权限。
- 子代理被拒后若主 Agent 只发文字结束，按下节核对提交纠正。耗尽后重开应保留同轮失败记录和 Agent 最后说明，终态不显示无人值守重启授权。

使用 runtime 245、256、270、304 的 Node 用例检查网关、Conversation、Skill Run 和文件隔离。模拟模型写入测试工作区，可以验证派发和实际文件读写，不能代替 Zotero 实机或真实模型证据。

## Pi Skill Run 提交纠正验收

- 在 Auto 和 Interactive 中交替模拟文字结束、参数错误、混合工具调用和清单不可读。首轮之后每个请求最多纠正三次，混合提交整批不执行。核对模型收到的字段、类型或产物诊断以及剩余次数。文字中的 JSON 不能直接成为结果。
- 纠正阶段只开放当前工作区的 `read`、`ls`、`find`、`grep`、`write`、`edit` 和单独调用的 `submit_skill_result`。补写清单不占纠正次数。核对 Shell、委派、写库、包文件、用户快照和越界路径均不可用。
- 中断后重开并继续，核对原请求保留已用次数、受限工具及累计预算。成功补交后检查回执 `provenance.repairRounds`，结果只封存一次。耗尽后核对 `skill_result_not_submitted` 与工具拒绝证据，不能触发写回。
- 缺少输出 Schema、已提交有效业务错误、取消、等待、未知副作用及运行故障均沿用既有处理。离线用例见 runtime 240、248、270、278。

- 文献分析在自动批准下派发十份独立草稿，逐份读取结果。同批插入一项同时申请文件和文献库写入的任务，只有该项返回 `policy_denied`。深读支持文件交付和只读返回。检索入库子代理使用分配的工作区路径，不使用私有临时目录或直接入库。
- 创建、更新 Topic 的准备步骤和研究包导出保持只读。禁止项不得单独触发审批，同批只读任务仍能完成。只读任务即使请求写工具也不可取得它。
- 父级显式授权须同时包含工作区写入效果和当前工作区资源键。普通 Skill Run 默认没有预授的资源键。缺少授权时，交互模式按批审批，Auto 依照自动批准设置执行。变更已审批的目标后须重新审批。Conversation 沿用其自身的授权规则。
- 实机验收使用隔离测试库，记录批准设置、派发任务数、每项状态、草稿可读性及最终写回回执。主代理接管后成功写回不能证明子代理成功。不得把原始文献内容、路径或凭据纳入提交证据。

## 内置 Agent 运行诊断

Pi 1.11 在创建响应流时读取 `performance.now()`。插件启动脚本向独立的脚本作用域提供 Gecko 时钟。验收时应检查生产 XPI 内的 bootstrap，单独在测试窗口中看到 `performance` 不能证明插件作用域具备同等能力。

在 Dashboard 的「运行日志」下打开「内置 Agent」，可按会话或 Skill Run 检索运行、故障和审计事件。Workspace 中失败任务的详情也提供「查看诊断」。排查时先核对轮次和阶段，再查看 HTTP 状态、异常类型与恢复建议。执行成功和工作流写回分别显示。停止请求会再次核对当前轮次。

事件索引可从原始记录分批恢复。列表每页最多 50 条，详情读取最近 50 条相关事件及最多 256 KiB 的审计尾部。历史记录只有 `model_failed` 时无法反推出缺失的异常。诊断证据只保留受限字段，不应加入请求正文、凭据、响应正文或异常堆栈。

## 固定升级基线

用户指定当前 dev HEAD `9218f30899e47d6e9b852dec978be81b1f802c2f` 为 v0.9.0 基线。从该 commit 导出到临时目录，使用既有构建工具运行 `zotero-plugin build`，保留 v0.9.0 XPI、摘要和构建身份。禁止以历史 GitHub artifact 或当前 Pi 分支生成的 v0.9.0 文件替代。

本次基线工件是 `.scaffold/pi-acceptance/baseline-v0.9.0.xpi`，身份文件 `.scaffold/pi-acceptance/baseline.json`。该文件为本地证据，不能证明 v0.9.0 已发布。升级流程先安装基线并经旧版插件创建受控 ACP/SkillRunner 配置和历史，之后安装较高版本候选并核对保留结果。每日 profile 只能作为只读复制来源。

## 发布范围预检

在干净候选构建完成后运行预检。首次验收省略 `--pi-baseline`。后续可提供最近一次全量通过且已发布的原始 `summary.json` 和 `zotero-agents.xpi`。该目录独立于固定的 v0.9.0 升级基线。

```shell
npm run --silent check:pi-runtime-acceptance -- --plan \
  --xpi .scaffold/build/zotero-agents.xpi \
  --pi-baseline .scaffold/pi-acceptance/last-full
```

预检成功仅代表生成计划。正式聚合和发布协调使用同一个 `--pi-baseline`，核对原包、GitHub 正式发布和 Git 祖先关系。容量研究独立运行，任何发布范围都不自动调度。

| 范围 | 允许的变更 | 可复用项 |
| --- | --- | --- |
| ordinary | 文档、归档及仅版本号变化 | Pi 行为、目录、开发清理、人工 |
| presentation | 另改内置 Agent 设置标签映射 | 人工项 |
| settings | 另改 Pi 设置接入模块 | 无 |
| full | 其他路径、测试定义、共享依赖、无法判定或基线无效 | 无 |

混合变更采用各项必测范围的并集。始终采集本次包体、本地检查、完整宿主兼容性、安装和升级证据。基线来源保留旧提交与 XPI 摘要，不能递归复用。保留当前候选全部尝试，有当前记录的项目单独判定，不能用旧结果覆盖失败。安装失败直接结束该轮负载。

## 运行顺序

以下为全量流程。按预检逐项采集 `source=candidate` 的证据，单独执行其他常规发布门禁。

1. 运行 `npm run test:node`、`npm run lint:check` 和 `npm run build`。运行已有 Workspace identity、安全、持久化、未知效果和 Windows stdio canary 用例，记录对应结果。
2. 运行 `npm run test:zotero:compatibility:plan -- --gate=release --json` 检查当前矩阵。formal XPI 和完整行为使用现有 matrix/worker；Pi 行为位于 `tests/zotero/e2e/full`，只通过 `npm run test:zotero:e2e` 执行。保持 profile、进程、清理和 suite health 证据。
3. 同一 source/lock/settings 进行 Pi 开启和测量排除控制构建。控制只排除 Pi 入口/注册，保留 Broker/shared。记录实际 raw/gzip/XPI 差值和浏览器导入检查。大小预算为 raw 20 MiB、gzip 1.5 MiB、XPI 2 MiB；超过任一上限须提供候选绑定的维护者批准。预算统一读取 `src/config/piRuntimeBuild.ts`。
4. 逐项采集人工 receipt 并聚合 JSON 与 Markdown。发布需要独立授权。

### 局部复跑

保留全部原始回执。相同提交、干净工作树、XPI、版本、容量和宿主下，按时间合并 core、ui、workflow。某域尚未运行时，用原命令加 `--domain=ui` 等参数只跑该域。完整域无需用例清单。使用 `ZOTERO_TEST_GREP` 或 `ZOTERO_TEST_ENTRY` 后，单独的成功退出不能证明全域通过。

定向复跑通过 `--evidence` 补交逐次核实的记录。沿用 `compatibility:<target>:full`，environment 为宿主 ID、空格和实际版本。每次的 artifact 指向实际回执，behavior 数组的每项按 domain 和 status 记录。局部结果必须带 cases，例如 `{"domain":"core","status":"failed","cases":{"expected":["a","b","c"],"passed":["a"],"failed":["b"]}}`。使用同一完整清单的稳定、唯一、脱敏用例 ID。重跑 b 和遗漏的 c 时仍列出全部 expected，只在 passed 和 failed 中列出本次观察。清理钩子失败归属关联用例。空结果、清单缩减、其他宿主及未执行用例不能填补缺口。旧单域回执缺少筛选标志时需人工核实完整性并通过同一证据格式提供。

### 按需容量研究

明确要求研究容量时，先在双平台分别探索 4、6、8、12 槽，再用最终候选测量。保留每次观察与原判定。容量结果只决定研究结论，不影响功能验收。

matrix worker 复用 `build-root` 中已构建的插件。修改生产模块后先运行生产 `npm run build`，再运行 `npm run test:zotero:compatibility:prepare -- --gate=main --build-root=.scaffold/build`，使本地行为测试加载新插件与当前源码的本机 sidecar。正式 XPI 按下方安装候选命令准备。

### 混合负载判定

Windows 6 槽生产构建在一个前台、四个后台任务并发时，两次测得事件循环 P95 为 190 ms 和 181 ms。据此将 Linux 和 Windows 的混合负载 P95 上限定为 200 ms，等于上限时通过。最长停顿和有预留槽时的前台准入等待仍各不得超过 1 秒。RSS 峰值和静置后增量上限仍为 1 GiB 和 256 MiB。缺失观测、事件丢失、饥饿、超额准入或未解释的失败仍阻止通过。

探针与测量评估共用 `tests/zotero/performanceProbeDigest.ts` 中的 `PI_CAPACITY_LIMITS`。

## 收集命令

跨宿主验收使用同一份候选 XPI。设置 `ZOTERO_TEST_CONTENT_CHANNEL` 和 `ZOTERO_TEST_CONTENT_VERSION` 后，兼容性测试会安装并核对该频道的内容包。需要固定发布快照时，将 `ZOTERO_TEST_CONTENT_FEED_COMMIT` 设为官方工作流仓库 `content-feed` 分支已核验的完整提交 SHA。隔离 profile 的主、备用订阅地址都会指向该提交，安装器仍校验包摘要和版本。

构建对照使用独立输出目录，测量期间保持源码和测试定义不变。构建控制只用于这对工件。

```shell
npm run measure:pi-runtime-bundle -- \
  --out .scaffold/pi-acceptance/bundle \
  --bundle .scaffold/pi-acceptance/bundle-record.json \
  --artifact .scaffold/pi-acceptance/bundle.json

npm run test:zotero:compatibility:run -- \
  --gate=acceptance --target=zotero-10-linux-x64 \
  --mode=behavior --suite=full --domain=e2e --families=PI --install-candidate-xpi

npm run test:zotero:compatibility:run -- \
  --gate=main --target=zotero-10-linux-x64 --mode=xpi-smoke \
  --suite=full --previous-xpi .scaffold/pi-acceptance/baseline-v0.9.0.xpi
```

安装链的真实目录 HTTP 观察可显式加 `ZOTERO_PI_CATALOG_HTTP=1` 和 `ZOTERO_PI_CATALOG_OBSERVATION_PATH=<existing-receipt-root>/installed-catalog-http.json`。它通过安装插件的独立设置窗口执行一次 `pi-catalog-refresh-public`，检查采纳状态与实际 Runtime，保存官方 revision 和实际宿主版本；测试模块不执行目录刷新。该文件只证明 `official-http`，不自动补齐其它目录观察。

安装态 A/B 采集单独使用 `ZOTERO_PI_CATALOG_AB_OBSERVATION_PATH=<existing-receipt-root>/installed-catalog-ab.json`，并设置 `ZOTERO_PI_CATALOG_HOST_ID=<compatibility-target-id>`。A/B 通过安装插件 Settings UI 采纳两份受控 overlay 元数据；若同时设置 HTTP 开关，两种工件共用一次官方目录刷新并写入各自路径。用量项只在公开 owner-details UI 显示完整、已知的分项 token 汇总时记录为 observed；原始显示值始终留在 A/B 工件中，未知或不完整值不会计为通过。

`--families=PI` 只筛 compatibility worker 的 Phase 1 family，不限制 full E2E 中的其他 test suites。开发行为定向运行使用 `ZOTERO_TEST_GREP='System E2E (runner foundation|Phase 3 builtin Pi runtime)'`，保留 foundation 的实际宿主身份。安装链还须在 grep 中保留 `formal XPI compatibility smoke`。`release` gate 只接受 tag 候选；开发行为使用 main gate，安装完整候选使用 acceptance gate，不伪造 tag。XPI smoke 的升级路径使用 main gate，基线先于候选安装。

同一源码副本中的宿主运行须串行：wrapper 使用该副本的 `.scaffold/zotero-stderr-drain.sh`，并行运行会覆盖重启入口，导致版本串用。容量测量期间也不得并行运行其它宿主或构建负载。

合并 dev 后，PI-07 通过声明采集权限的工作流验证文献入库、合成 PDF 下载、附件审批与父条目回执，PI-08 验证 Conversation 无法调用该任务的采集工具。可用 `ZOTERO_TEST_GREP='System E2E runner foundation|PI-0[78] '` 在同一行为矩阵中定向运行。合成页面与 PDF 由本地测试服务提供。

Windows wrapper 只终止待重启的 Zotero owner，并观察其退出；sidecar 自行处理父输入关闭。重启快照保留数据库和宿主 profile，排除 Mozilla 进程锁与独立的 `chrome_debugger_profile`。包体对照构建须与会加载构建配置的 Node/宿主测试串行，避免生成类型变化使 `sameInputs` 失效。根 TypeScript 配置默认 `noEmit`，检查命令不得生成与 TS 并存的 JS。

容量探索每轮约 19 分钟。`ZOTERO_PI_CAPACITY_PROBE=1` 会关闭 Browser Toolbox，避免调试器影响 GC 耗时和 RSS；scaffold 仍通过调试连接安装测试插件。逐轮将 `PI_RUNTIME_CAPACITY` 设为 4、6、8、12，构建后读取该 XPI 的 SHA-256。安装候选中的 Synthesis bundle 必须与当前源码及已暂存 bundle 匹配；所有七平台 manifest 的身份也须一致。当前开发 E2E 使用本地编译 sidecar，正式 XPI smoke 使用候选自带资产，两类证据不能混用。容量 probe 不会安装 XPI，必须由现有 compatibility worker 先执行安装链。

```shell
PI_RUNTIME_CAPACITY=4 ZOTERO_BUILD_DEBUG=0 npm run build
ZOTERO_COMPAT_LANE=acceptance npm run test:zotero:compatibility:prepare -- \
  --build-root="$PWD/.scaffold/build" --install-candidate-xpi

ZOTERO_PI_CAPACITY_PROBE=1 ZOTERO_PI_CAPACITY_STAGE=exploration \
ZOTERO_TEST_CONTENT_CHANNEL=dev ZOTERO_TEST_CONTENT_VERSION="$published_dev_version" \
ZOTERO_TEST_PERF_PROBE=1 \
ZOTERO_TEST_PERF_PROBE_OUT="$PWD/.scaffold/pi-acceptance/capacity-4-performance.json" \
ZOTERO_PI_CAPACITY_COMMIT=<source-commit> \
ZOTERO_PI_CAPACITY_XPI_SHA256=<built-xpi-sha256> \
ZOTERO_TEST_GREP='formal XPI compatibility smoke|Pi installed XPI capacity workload' \
npm run test:zotero:compatibility:run -- \
  --gate=acceptance --target=zotero-10-linux-x64 --mode=behavior \
  --suite=full --domain=e2e --families=PI --install-candidate-xpi --timeout-ms=1500000
```

每个容量值都须重新构建、prepare/install，使用同一容量 XPI。此 grep 仅收集安装链和容量记录；matrix 会因未运行 Pi 行为组而返回 `pi_behavior_missing`，须分别检查容量记录和安装链，不能把这个定向 receipt 当作完整矩阵通过。完整 Pi 行为及完整 E2E family 验收仍须另跑。

Conversation 和 Interactive Skill Run 使用 foreground lane；Auto Skill Run（含显式继续）及启动时的安全 Skill Run 续跑使用 background lane。两槽前台预留由生产生命周期执行。表述测量结果时分别列出 XPI 槽位上限、驱动负载和负载阶段由 `queue.capacity` 观测的实际占槽峰值。在 12 槽 XPI 上设置 `ZOTERO_PI_CAPACITY_STAGE=exploration ZOTERO_PI_CAPACITY_WORKLOAD=6` 可补测一个前台、五个后台的混合负载。

将 `published_dev_version` 设为当前 dev feed 中的版本。最终 12 槽候选的源码提交后，才使用 `ZOTERO_PI_CAPACITY_STAGE=final` 在同一 XPI 上测量 6 并发；开发工作树中的探索记录始终保留开发状态。

LLM Provider 账号与 Zotero 文献金例是不同输入；文献金例本身不保证存在可用 Provider 授权。ChatGPT smoke 使用隔离 profile 中已经完成浏览器授权及欢迎确认的注册，执行官方模型发现，再按该注册的可执行模型调用生产 Conversation 模块。来源 profile 只能只读复制；旧 Codex 凭据不满足 ChatGPT 注册合同，fixture 和以前的 smoke 记录不能替代候选的真实账号观察、正式安装 XPI 或人工 receipt：

```shell
ZOTERO_E2E_GOLD_DATA_DIR=<read-only-data-source> \
ZOTERO_E2E_GOLD_PROFILE_DIR=<read-only-profile-source> \
ZOTERO_SKILLS_RUNTIME_ROOT=<isolated-runtime-copy> \
ZOTERO_PI_LIVE_SMOKE=chatgpt ZOTERO_PI_LIVE_MODEL=gpt-6-luna \
ZOTERO_PI_LIVE_OBSERVATION_PATH=<isolated-observation-output.json> \
ZOTERO_TEST_GREP='Pi live ChatGPT smoke' \
npm run test:zotero:e2e
```

`ZOTERO_PI_LIVE_MODEL` 必须明确指定来源 profile 已保存的 ChatGPT 模型卡；smoke 通过卡片所属连接解析注册，官方发现须包含同一模型，不自动选择目录首项。来源 profile、data 和 runtime 均须在宿主退出后只读复制；runtime 中的注册状态也属于账号输入，不能只复制 prefs。来源不得放在本次 runner 会清空的 `.scaffold/test` 内，必要时使用已有 compatibility workspace materialization 在独立目录执行同一 runner。

该组验证生产 Conversation 流式持久化、[命名空间函数](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)及完整上下文续调用、合成 Auto Skill 的结果提交和写回，以及原生搜索与引用。这些在线用例独立记录测试结果。先用生产目录解析已有模型卡，再在隔离副本内调整同一张卡，不追加工具声明。对 `gpt-6-luna` 选择 `medium` 并检查实际请求档位。dev 实测设置 `ZOTERO_TEST_CONTENT_CHANNEL=dev` 和对应的 `ZOTERO_TEST_CONTENT_VERSION`。仅验收对话和任务时将 grep 限定为 `reuses the selected ChatGPT authorization|completes a real namespaced function|seals a synthetic Auto Skill Run`。所有配置调整仅在副本内执行。

脱敏观察写入 `ZOTERO_PI_LIVE_OBSERVATION_PATH`，包括实际 HTTP 状态、completed、用量完整性、namespace/续请求契约和引用是否存在；不保留响应正文、凭据、账号标识或引用内容。自定义 debug 事件不属于 system-E2E manifest 的存储合同，因此独立观察文件必须随 receipt 一起保留。

可信代理 DNS 返回 `198.18.0.0/15` 时，按关闭、开启、再次关闭 Fake-IP 兼容的顺序测试同一来源。关闭时应收到 `pi_network_fake_ip_approval_required`，开启时须核对搜索结果。混合私网解析、元数据和未出现在本次 DNS 结果中的 Fake-IP 对端仍须被拦截。不能将普通文本探测通过视为搜索通过。

MiniMax token plan（中国区）通过宿主环境变量 `MINIMAX_CN_API_KEY` 读取密钥；测试只在 profile 副本内保存加密凭据，密钥不写入环境 fixture、日志或工件。中国区 OpenAI 兼容端点为 `https://api.minimax.cn/v1`，模型为 `MiniMax-M3.1-Flash-Preview`；使用 `low`，协议字段为 `reasoning_effort`，省略时官方默认为 `max`，见 [官方 Text Generation 指南](https://platform.minimax.cn/docs/guides/text-generation)。目录中缺少模型时，测试经生产 refresh 通道加载受控 overlay，声明 1M 上下文、128K 输出预算和思考档位；这些属于测试配置，不是在线模型发现。smoke 断言冻结选择与流式持久化，线格式由 Provider 接口测试验证。其自动观察可供 `manual:api-key` 的人工验收参考，仍需候选绑定和 confirmer：

```shell
ZOTERO_E2E_GOLD_DATA_DIR=<read-only-data-source> \
ZOTERO_E2E_GOLD_PROFILE_DIR=<read-only-profile-source> \
ZOTERO_PI_LIVE_SMOKE=minimax-cn ZOTERO_TEST_GREP='Pi live MiniMax smoke' \
npm run test:zotero:e2e
```

登录、退出、清除后不可用和重连须分别观察并确认；旧 change 的通过记录不能自动认证当前候选。

## 证据聚合

新增证据数组的每项保存 `id`、`candidate`、`status`、`recordedAt`、`environment`、相对 `artifact`。candidate 包含 `sourceCommit`、`dirty`、`xpiSha256`、`version`、`capacity`。字段合同见 `scripts/check-pi-runtime-acceptance.ts`。正式兼容证据直接读取既有 v1 receipt，性能记录直接读取现有 performance probe。

每个 `mainBehavior` 宿主还需要 `compatibility:<target>:catalog` 和 `compatibility:<target>:development-cleanup`。这两项通过 `--evidence` 读取，不会从旧 compatibility receipt 自动推断通过。`installed.hostId` 和 `installed.hostVersion` 保存实际宿主身份并须匹配矩阵；`installed.formalXpi` 只有实际安装同一候选时才填写 true。受控输入只用于测试聚合逻辑，不能生成实机通过。

目录项的 `installed.catalog` 包含 `runtimeVersion`（实际固定依赖版本）、不同的 `revisionA` / `revisionB` 和 `unchangedXpi:true`。`installed.observed` 逐项记录 `official-http`、`new-model`、`new-turn-metadata`、`active-turn-frozen`、`unknown-capabilities`、`binding-preserved`、`seed-cache`、`update-failure-recovery`、`account-isolation`、`late-result-rejected`、`main-usage`、`compaction-usage`、`title-usage`、`history-usage-frozen`；每项必须有对应实际观察，包括用量完整性而非推测的零值。不能仅凭目录 HTTP 成功认证整项。

清理项的 `installed.cleanup` 包含 `sample:"synthetic-development-cleanup"` 与至少为 2 的 `startupsObserved`。观察项为 `retired-credentials-removed`、`retired-configuration-removed`、`retired-cache-removed`、`retired-defaults-removed`、`other-configuration-preserved`、`other-defaults-preserved`、`history-preserved`、`workspace-preserved`、`effect-receipts-preserved`、`unknown-no-replay`、`idempotent`。PI-06 在两次启动中分别检查合成 owner 的 workspace 文件、已结算 receipt 与不能续跑的未知 hold；旧观察中仅有历史计数和无关 profile 文件的记录不足以证明这些事实，不足的项保持 missing/failed。此样本与固定 v0.9.0 的 ACP/SkillRunner 基线升级独立保留。

```shell
npm run check:pi-runtime-acceptance -- \
  --xpi .scaffold/build/zotero-agents.xpi \
  --evidence .scaffold/pi-acceptance/evidence.json \
  --bundle .scaffold/pi-acceptance/bundle-record.json \
  --receipt relative/path/to/receipt.json \
  --out .scaffold/pi-acceptance/summary
```

可重复提供 `--receipt`、`--bundle` 和 `--performance`；缺失必需项返回 2，输入失败返回 1。输入只有手工确认时才填写 `confirmer`，脚本不会自动生成人工通过。JSON 保存全部尝试，Markdown 列出 blocking/status/attempt count。不能删除失败再把重跑描述为首次通过。

发布协调使用 `--pi-acceptance <summary.json> --pi-xpi <candidate>` 独立核验。仅经用户逐项批准的缺证可另传 `--pi-exceptions <decision.json>`，包含 version、完整 candidate、recordedAt、decision 和 scope.live、scope.catalog 两个 ID 数组。只适用于没有尝试的人工和目录项，保留原始缺失状态，不能充当完整发布基线。

## 官方模型目录维护

Change B 把模型目录从随插件打包的 OMP 依赖换成 pi.dev 官方公开供给加固定 seed。目录身份是官方 `x-pi-model-catalog-revision`，与插件版本无关：在同一候选、同一 Runtime 版本上切换目录快照 A→B，观察后续新 turn 采用新元数据、当前 turn 与历史费用保持冻结。这里的 A/B 是目录快照；v0.9.0 基线 XPI 到候选 XPI 的安装升级仍按上面的独立安装链采集。

维护工具是 `scripts/pi-model-catalog.ts`，三条命令都经 `src/modules/piModelCatalogData.ts` 的同一 normalizer：`check` 联网读取指定运行版本的官方目录，`check-seed` 离线校验内置 seed 或已准备工件，`prepare-seed` 把固定的官方原始输入与 provenance 写成新工件目录。请求固定为 `https://pi.dev/api/models?pi-version=<actual>&types=chat,image,classifier`，显式版本跳过 UA 推导，不带凭据且拒绝重定向。运行版本必须是精确 `X.Y.Z`，不接受 latest、范围或预发布猜测。

```shell
npm run check:pi-model-catalog -- --out .scaffold/pi-catalog/report.json
npm run check:pi-model-catalog-seed -- --out .scaffold/pi-catalog/seed.json
npm run prepare:pi-model-catalog-seed -- \
  --input <downloaded-official-input.json> \
  --revision <x-pi-model-catalog-revision> \
  --minimum-pi-version <x-pi-model-catalog-minimum-version> \
  --runtime <exact-runtime-version> \
  --out .scaffold/pi-catalog/seed-artifact
```

`prepare-seed` 把原始字节和 provenance（source URL、runtime、revision、最低版本）写成指定的新文件或目录，已存在则失败；采用工件仍是审阅后的普通改动，不存在自动 seed PR。分类分开报告：`incompatible`（该版本无兼容目录，或官方最低版本高于本运行）、`schema`（必需响应头缺失，或载荷无法被同一 normalizer 解释）、`unsupported`（501 预留路由、400/401/403 请求被拒）、`network`（传输、超时、超大响应、5xx）。空目录是合法成功状态，不是故障：监测只报告事实，不另设供给健康门禁。退出码 0 全部兼容，2 供给失败，3 仅网络失败，1 输入或用法失败。

2026-10-03 在本机对 1.0.0 与 0.80.7 实测：两者同为 `compatible`，revision `sha256-d28b6de6…`、最低版本 0.80.7、1529 条 chat 模型 / 41 个 provider，与内置 seed 一致；`0.80.6` 返回 404 并归为 `incompatible`。`prepare-seed` 产物的原始字节与下载文件逐字节相同。

每日监测由 `.github/workflows/pi-model-catalog-compatibility.yml` 的 cron 与 workflow_dispatch 执行：candidate 取源码 manifest 的 core 精确版本；released 是事实——从最新已发布 tag 的 `package.json` 读出的 Pi SDK 精确版本，没有目录客户端的 tag（含无发布客户端）就只用 candidate，不用插件版本或 latest 推断。版本去重后逐个检查。失败沿既有 GitHub issue 流程去重——命中同名开放 issue 时追加评论，否则新建；只有 `incompatible` / `schema` / `unsupported` 开 issue，纯网络失败只记录。除该 issue 外不自动发消息，不自建镜像，不自动升级 SDK。

本地开发证据包括既有 core/UI runner 中的官方 HTTP、固定 Runtime 下的目录 A→B、冻结选择和未保存配置保留。详情与实际宿主身份见归档的 `decouple-builtin-pi-model-catalog/verification.md`。这些运行加载工作树测试包；正式安装 XPI 的证据仍须由现有 E2E 与 compatibility runner 采集，绑定 clean commit、候选 XPI SHA-256、宿主身份和实际官方 HTTP 结果，并核对返回 revision 与该候选的 seed/缓存 revision。C20 仍未完成：完整 clean-candidate 宿主矩阵与人工 receipt 仍归 C20，本节开发结果不能勾选正式宿主或账号验收任务。

## 配置界面入口

Pi 的模型连接、模型卡片、ChatGPT 注册、MCP 来源、搜索来源与目录维护在独立的 Zotero Agent 设置窗口中配置，入口是首选项中紧邻 Backend Manager 左侧的 `pref-zotero-agent-settings` 按钮；Backend Manager 只保留固定后端状态与打开该窗口的动作，Assistant Workspace 的 Pi 配置动作也直接打开同一窗口。人工 receipt 中涉及配置界面的观察在该窗口执行，窗口关闭时未保存草稿按保存、放弃或继续处理，重新打开保留未保存内容。

候选身份、门禁、`manual:*` 观察项、收集命令与容量口径均不因界面入口改变；受控界面证据不能认证 C20 当前正式候选，所需人工 receipt 仍须收集。

安装链与容量驱动通过 `installedPiSettings()` 打开该独立窗口，发送带 requestId/objectId 的 settings 消息，分别保存连接、模型卡和各默认用途，并等待最新 snapshot。测试 overlay 路径由隔离 profile 的 fixture 准备，安装插件通过空 payload 的 `pi-refresh-overlay` 自行读取与采纳；不把路径塞进线路或从测试模块执行目录 owner。Backend Manager 驱动继续用于固定基线的 ACP/SkillRunner rows，与 Pi 设置驱动分开。

## 原生 Skill 激活与恢复

Conversation 首次请求只列可调用的 ID 和原生描述。调用 `skill({"name":"tag-regulator"})`，等待回执后再用 `read` 读取 `skill://tag-regulator/references/tag_standard.md`。同批提前读取应返回 `pi_skill_not_active`。下一次请求应带一份完整指令，回执只含 ID 和虚拟根。把工具结果压出尾部，连续压缩并重开。按 owner 核对正文身份、顺序、出现次数和输入估算，验收记录只保存计数、摘要和错误码。

Workflow 第一次请求即含主包、run 指令、输入和输出契约，无主包工具调用。激活辅助包后核对主包仍在最前，只有原任务可以提交并取得写回回执。缩小窗口时检查 `context_budget_exceeded`，无法容纳的新包不进入激活集合。替换同名包后，原 owner 保留指令，读取和绑定返回 `pi_skill_changed`。恢复原包或开启新会话。其他包继续可用。

Shell 的 `skill` 参数每次只绑定一个包。工作目录保持为任务工作区，普通 Conversation 命令不继承上次绑定。重启不会运行辅助包的依赖准备。如果绑定返回 `pi_skill_runtime_unavailable`，再次调用 `skill`，按当前权限准备解释器。成功后沿用原激活记录。等待批准时变更包或运行时须使旧批准失效。原生 Shell 会接触真实目录，脚本和输出可能暴露本机路径，文件工具的只读限制不构成系统沙箱。

在隔离测试 profile 中运行 286 的 tag-regulator 用例。它只对该测试会话启用自动审批。另用 281、282 核对已有工具及调度边界，用 288 核对 Workflow 准备、执行和结算。

```powershell
$env:ZOTERO_TEST_ENTRY = 'tests/zotero/core/lite/286-pi-conversations.zotero.test.ts'
$env:ZOTERO_TEST_GREP = 'activates tag-regulator'
$env:ZOTERO_TEST_PI_SKILL_ROOT = (Resolve-Path skills_builtin).Path
npm run test:zotero:core
```

以下命令均以 `skill: "tag-regulator"` 绑定，输入为工作区内的合成 `result.json`。检查排序和去重，并确认未修改安装目录。

```powershell
& $env:ZOTERO_SKILL_PYTHON (Join-Path $env:ZOTERO_SKILL_ROOT 'scripts/normalize_output.py') --output result.json
```

```bash
"$ZOTERO_SKILL_PYTHON" "$ZOTERO_SKILL_ROOT/scripts/normalize_output.py" --output result.json
```

## 内置 Agent 的 Python Skill 实机验证

在已配置 Zotero 测试二进制和内容频道的 PowerShell 会话中运行。该用例使用隔离测试库、合成 Markdown 和固定模型响应。首次运行时 uv 可能需要下载声明的 Python 和依赖。

```powershell
$env:ZOTERO_TEST_ENTRY = 'tests/zotero/core/lite/288-pi-skill-runs.zotero.test.ts'
$env:ZOTERO_TEST_GREP = 'Pi Skill Runs in real Zotero'
$env:ZOTERO_TEST_PI_LITERATURE_DIR = (Resolve-Path skills_builtin/literature-analysis).Path
npm run test:zotero:core
```

确认原生 Shell 能在任务目录调用安装目录中的脚本，取得分类步骤，再确认模拟的结构化 Skill 错误以失败结算。仅探测阶段能导入依赖不足以证明解释器在探测进程退出后仍可使用。

## 人工 inventory

固定 Zotero 10 测试环境；每条 receipt 绑定候选和 confirmer，`manual.zoteroMajor` 记录实际宿主主版本（必须为 10），`manual.observed` 保存已观察的稳定行为，`manual.sourceEvidence` 只引用脱敏的相对工件。

| ID                                | 必须观察                                                                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manual:api-key`                  | `streaming`                                                                                                                                                          |
| `manual:chatgpt-lifecycle`        | `login`, `discovery`, `scope-plan-state`, `streaming`, `function-continuation`, `actual-completed`, `actual-usage`, `refresh-or-reuse`, `logout`, `unavailable-after-clear`, `reconnect` |
| `manual:exa`                      | `search-results`，默认来源                                                                                                                                           |
| `manual:byok-brave-or-perplexity` | `search-results`，直接 BYOK 来源                                                                                                                                     |
| `manual:openai-web-api-key`       | `search-results`                                                                                                                                                     |
| `manual:openai-web-chatgpt`       | `search-results`, `actual-completed`, `citations`                                                                                                                    |
| `manual:anthropic-search`         | `search-results`，采用已确认的 Anthropic 来源                                                                                                                        |
| `manual:anonymous-fetch`          | `public-content`                                                                                                                                                     |

搜索证据保留实际来源与相关结果语义，HTTP 成功不能单独满足条件。工件不含密钥、OAuth token、原始响应、私有文献内容或用户绝对路径；外部服务不可用时记录 missing/failed，推迟验收。

ChatGPT 证据须由候选插件完成浏览器授权、官方 `/v1/models` 发现、文本调用、函数调用及结果续调用。实际 Responses terminal 与 usage 由共享 Provider 记录；Pi 的 `done`、本地 fixture 和原生宿主原型不能替代服务证据。只有账户发现具有 SIWC 适用的可靠上下文事实时才能发起调用，缺少事实或服务能力仍是未通过的 gate。

Change C 的开发升级样本独立于上面的固定 v0.9.0 基线安装链：在隔离 profile 中合成旧 `openai-codex` 加密 envelope、配置、引用默认项与账户目录缓存，同时保留 API-key 配置和历史。安装候选并观察旧开发数据被精准清理、其它配置/default/history 保留；重复启动结果应一致。receipt 标注 synthetic-development-cleanup 和样本来源，不冒充真实旧账号、远端撤销或基线安装升级。收集仍走现有 installed-plugin / E2E 路径，不能改六宿主矩阵、基线 SHA、容量或数值阈值。

现有 `307-pi-synthetic-cleanup.zotero.test.ts` 使用 PI-06 的两次实际宿主重启，只在显式开关和空凭据 profile 下运行。使用独立 materialized workspace；其 scripts/config 必须是该副本的实际文件，启动前核对 runner 显示的 profile/data/build 均属于副本。不要从工作树根目录运行该样本，也不要复制真实账号输入。断电式重启前显式刷新合成 pref，安装插件的启动清理是唯一被测入口，测试不直接调用清理函数。

```shell
ZOTERO_PI_SYNTHETIC_CLEANUP=1 \
ZOTERO_PI_SYNTHETIC_CLEANUP_OBSERVATION_PATH=<isolated-observation-output.json> \
ZOTERO_TEST_GREP='formal XPI compatibility smoke|System E2E runner foundation|Pi synthetic retired development cleanup' \
npm run test:zotero:compatibility:run -- \
  --gate=acceptance --target=zotero-10-linux-x64 --mode=behavior \
  --suite=full --domain=e2e --families=PI --install-candidate-xpi \
  --build-root="$PWD/.scaffold/build"
```

先对同一构建目录执行上文的 acceptance prepare。兼容 runner 为每轮创建隔离的数据目录、profile 和 runtime，安装候选后直接交给 PI-06 在空凭据库中写入合成样本。普通安装和升级测试另行运行，并验证完整 Conversation 与 Auto 工作流。

独立观察保存 seed、first-installed-startup、second-installed-startup 的合成计数、保留事实和 cleanup marker，不写入加密 envelope、私有路径或真实账号信息。workspace/effect/unknown 检查使用固定合成持久事实，真实在途工具被打断及不重放另由 PI-05 观察。既有 runner 在每次恢复前观察旧进程退出。该定向运行的完整 Pi 行为组会报告缺项，样本验收以两次真实启动的观察为准。

源码或测试定义变化后重新执行发布范围预检。C20 只有全部必需证据通过才允许完成验证、同步与归档。不得因基础设施已实现而勾选真实宿主或账号任务。
