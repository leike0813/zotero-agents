# Zotero E2E 测试

## Zotero 11 窗口验收

在隔离 profile 使用 11.0.1 正式版安装候选 XPI 和配套内容包，重启后核对菜单与首个库标签。运行现有 ACP interleave 场景检查第二库标签的工具栏及侧栏文档身份。另在实机固定 Reader 到首位，切换两个库标签，卸载并恢复后台标签，然后打开第二个主窗口。依次检查以下行为。

- 从第二窗口打开已存在的 Workspace、Synthesis，焦点应回到所属窗口。关闭调用窗口后原实例仍可使用。
- 在工作流准备期间切换库标签，结果只可来自原选择。关闭导航目标或所有库标签后，库导航应安全失败，Reader 仍可用。
- 保持一个后台任务运行，关闭其来源窗口，再重开库视图。检查任务持续运行，工具栏和侧栏各出现一次。禁用再启用插件后重复检查。
- Windows 按本文的真实鼠标关闭和延迟观察流程验收。记录实际宿主版本、候选摘要及每项结果。

运行 `ZOTERO_TEST_GREP='System E2E runner foundation|retrieval-semantic-search-01' npm run test:zotero:e2e` 可验证工作台语义搜索。用例在隔离库中创建三篇含 Markdown 全文的中文论文、一份受管分析笔记和一个主题，通过工作台发布四类来源，重开页面后检索并打开论文和主题。回环嵌入服务为同义问句延迟 11.5 秒，另以 HTTP 401 验证错误码能传到页面。ACP Chat 使用现有受控 ACP fixture 和真实 Chat prompt；fixture 从 ACP Chat 注入的 Host Bridge profile/token 对本机 MCP `/mcp` 执行真实 `tools/call`，并按 1/3/6 并发，ACP transcript 必须显示完成的 tool call。用例以当前 ACP Chat 注入诊断、Skill ownership manifest 和 Skill 副本 SHA-256 核对 `zotero-bridge-cli` 当前副本。首次 ACP burst 是索引发布后的冷搜索，后续 ACP burst 与真实 Bridge CLI、MCP HTTP、Workbench 生产 client 的 burst 是热搜索；全部路由检查签名 evidence ref、完成状态和 sidecar 健康，耗时写入 `retrieval-search-bursts.json`。ACP fixture 只把合成条目 query/ref 发往本机 Bridge；不会读取或远发真实文库内容。

默认使用本地回环 mock，不访问外部 embedding 服务。显式 opt-in 的 Ollama 校准只能使用 runner 的 `foundation-v1` Committed Seed 和本用例生成的合成条目；禁止 gold 或外部数据目录。该模式会把合成条目的文本发送到 `192.168.13.111:11434` 的 `qwen3-embedding:4b`：

```powershell
$env:ZOTERO_E2E_RETRIEVAL_LIVE_OLLAMA = '1'
$env:ZOTERO_TEST_GREP = 'System E2E runner foundation|retrieval-semantic-search-01'
npm run test:zotero:e2e
```

并发检索后，CLI、MCP、ACP Chat 和 Workbench client 各自回读 metadata、全文、受管分析和 Topic 命中。每次回读须恰有一个 `match: true`，且内容与引用都和检索结果一致。随后通过 MCP 串行执行 16 次库条目搜索，核对向量参与及覆盖状态。隔离 runner 为该阶段的 Broker 私有端口绑定本轮 sidecar，结束后恢复默认 resolver。回读与串行搜索的端到端时间、覆盖及问题代码同样写入 `retrieval-search-bursts.json`。

Workbench 页面耗时从点击提交算到本次请求返回终态，以请求 ID 对应结果。页面重开后的首次查询记录为冷查询，模型本身可能已经驻留。

慢回环用例运行期间，隔离 profile 临时把 Gecko 的 `network.http.network-changed.timeout` 设为 90 秒，用例结束后恢复。默认设置下，Windows 报告网络接口变化约 5 秒后，Gecko 可能同时取消等待响应的本机 RPC 和编码连接，即使 sidecar 健康检查一直返回 ready。真实 Ollama 验收沿用宿主网络设置。

若要检查 mock 路径，保持 live 标志未设置并运行：

```powershell
Remove-Item Env:ZOTERO_E2E_RETRIEVAL_LIVE_OLLAMA -ErrorAction SilentlyContinue
$env:ZOTERO_TEST_GREP = 'System E2E runner foundation|retrieval-semantic-search-01'
npm run test:zotero:e2e
```

用 Private Gold Source 运行同一用例时，真实库副本须包含一份至少 262,145 个 UTF-16 单元的引文分析。用例验收全库四来源重建、长分析高位片段回查，以及从检索结果打开论文和主题。`large-analysis-retrieval.json` 在运行 manifest 同目录记录耗时、长度、预览偏移和打开状态。

Windows 普通长路径回归位于 `tests/zotero/core/lite/165-runtime-platform-services.zotero.test.ts`。设置 `ZOTERO_TEST_GREP='supports ordinary Windows long paths'`、对应主版本的 `ZOTERO_TEST_ZOTERO_VERSION` 和实际 `ZOTERO_PLUGIN_ZOTERO_BIN_PATH` 后运行 `npm run test:zotero:core`。用例覆盖超出 259 UTF-16 的 Unicode 路径上的写入、复制、原子替换、追加、worker 范围读取、XPC 哈希、枚举、移动和 ZIP 兼容中转，并清理自己创建的目录。7/9/10 必须串行运行；长链接最终目标和真实网络 UNC 不由此用例证明。

图片 worker 的真实宿主回归位于 `tests/zotero/core/lite/276-note-image-worker.zotero.test.ts`。设置 `ZOTERO_TEST_GREP='Note image worker real runtime'` 和对应版本的 `ZOTERO_PLUGIN_ZOTERO_BIN_PATH` 后运行 `npm run test:zotero:core`；用例验证关闭首选项后的 JPEG/PNG 转换和原字节导入。7/9/10 分别执行并记录实际 `Zotero.version`；本机 10.0.2 的结果不替代兼容矩阵 10.0.1 收据。端到端场景继续使用本文既有 E2E runner。

`tests/zotero/e2e/full/306-note-image-apply.zotero.test.ts` 使用真实 worker 准备图片，再通过生产 note owner 随正文提交并验证幂等重放、附件归属与 MIME。设置 `ZOTERO_TEST_GREP='Note image atomic apply E2E'` 后运行 `npm run test:zotero:e2e`，使用 Committed Seed 和当前源码 sidecar。

`note-image-apply-02` 在普通离线运行中从 `ZOTERO_TEST_WORKFLOW_DIR` 加载本地 `export-literature-bundle`，验证大笔记、多图片、连续两次导出和临时文件清理。只有显式提供 `ZOTERO_TEST_CONTENT_CHANNEL` 时才安装已发布内容包，并要求同时提供准确的 `ZOTERO_TEST_CONTENT_VERSION`；安装或身份校验失败不会回退到本地包。

文献迁移 E2E（`304-literature-migration.zotero.test.ts`）的离线种子保留一个直接可迁移的父项，并用第二个父项的 References 与未闭合 Citation 触发真实 `unresolved_linkage` 分组决策。选择保留未闭合引用后，两者都必须可应用；测试结束清理两个父项。向导按服务当前的问题组数量进入 `problems` 或直接进入 `finalreview`，gold 运行不依赖合成种子的数量。

Workflow 设置交互位于 `tests/zotero/e2e/full/307-workflow-settings-submit.zotero.test.ts`。`WS-01` 覆盖 ACP/SkillRunner 默认确认、清空旧超时、关闭审批、保存重开及执行上下文；`WS-02` 通过嵌入式 Dashboard 生产入口覆盖防抖保存、重开、布尔往返、Host queue 保留及提供商切换后继续输入；`WS-03` 覆盖非法模型保留/阻止确认、切换提供商后立即确认及未失焦输入。后端使用合成缓存目录，场景不启动真实 Agent 或远程任务。所有偏好和页面 owner 均在 finally 清理。

Zotero 10 选择 `ZOTERO_TEST_GREP='System E2E runner foundation|WS-0'`，7/9 抽验选择 `ZOTERO_TEST_GREP='System E2E runner foundation|WS-01'`，同时指定 `ZOTERO_PLUGIN_ZOTERO_BIN_PATH` 和 `ZOTERO_TEST_ZOTERO_VERSION` 后运行既有 `npm run test:zotero:e2e`。runner 使用隔离的 Committed Seed，并从当前源码构建本地 sidecar；不得并行启动共享 `.scaffold` 的 build 或其它 Zotero runner。

E2E 测试复用现有 `zotero-plugin-scaffold`、Mock SkillRunner 和 Zotero 测试报告器。项目只有一个 System E2E runner：`npm run test:zotero:e2e` 通过 `scripts/run-zotero-test-with-mock.ts` 运行 `tests/zotero/e2e/full`。`npm run test:zotero:e2e:stress` 保留原入口。WF-01 使用独立阻塞单元进入 PR Linux 10、main/release Linux 7/9/10 门禁，不改变已有 Phase 1 单元的身份和晋级记录。

E2E 构建完成后，现有 scaffold hook 将当前插件产物复制到隔离 profile 的 `extensions/system-e2e-plugin/addon`，再由同一个 runner 临时安装。Gecko 内容进程可读取该扩展目录中的原生页面 actor；直接从工作区加载可能得到模块加载失败。此步骤保持内容沙箱开启，并包含当前源码构建的本地 Synthesis sidecar。

R9 / Stage 1 候选验收的 XPI、sidecar 安装身份与六个阻塞 cell 的证据关联见 [验收证据表](./synthesis-r9-stage1-acceptance.md)。
该验收使用兼容性 runner 的 `acceptance` lane：先以
`npm run test:zotero:compatibility:prepare -- --gate=acceptance --install-candidate-xpi`
校验已经构建的 XPI，再用相同 `--gate=acceptance --install-candidate-xpi`
运行各个 `--mode=behavior --suite=full --domain=e2e` cell。worker 在 catalog
之前通过 Zotero AddonManager 安装 XPI。验收 lane 复用同一个 `tests/zotero/e2e/full`
runner（不再复制 `300`–`302` 到平行目录），family 集合由 catalog 选中，PI family 用
`ZOTERO_SYSTEM_E2E_FAMILIES=PI` 定向运行；Windows 默认使用短的隔离根，避免 sidecar
session 配置路径超过系统限制。XPI 升级路径用
`--mode=xpi-smoke --previous-xpi <baseline>.xpi`（先装旧版、再由 suite 安装候选），与
`--install-candidate-xpi` 的 e2e 路径互不影响。`release` lane 仍只接收 tag 候选。
固定 Linux XPI 的 Zotero 7/9/10 Phase 1 cell 均已通过；三个 Windows cell
已有全通过的 dirty-source 诊断结果，但仍需 clean、same-source receipt，
六 cell 验收决策保持 `pending`。

## 测试层级

- Node 测试覆盖纯逻辑、契约和进程级 sidecar 路由。
- Zotero core/UI/workflow 测试覆盖宿主 API、页面交互与工作流集成。
- `tests/zotero/e2e/full` 覆盖完整插件构建、本地 Rust sidecar、真实 Host reverse-RPC 与跨页面业务流程。
- `npm run test:zotero:e2e:stress` 专门重复 Citation Graph 打开、关闭和重开，默认 100 轮。

普通 E2E 构建会把当前源码编译出的 Synthesis sidecar 放入测试插件，不使用仓库中既有的发布二进制。上述候选验收 lane 则安装已固定摘要的通用 XPI。

## Suite Baseline 与 family 生命周期

默认运行使用 `tests/fixtures/zotero-e2e/committed-seed-v1` 的 Committed Seed。当前 active identity 是 `system-e2e-seed.v2` / `foundation-v1` / revision `2`。`test:init` 在 Zotero 启动前校验 active registry、三字段 identity（`schemaVersion`、`fixtureId`、`fixtureRevision`）、portable 数据与隐私边界，然后把 seed materialize 到新测试 data 目录。同一 invocation 只创建一次 Suite Baseline；family 串行共享该 profile，不在 family 之间重置。

每个 Scenario Family 声明 namespace、Owned State、可选 Carry-over Set 和 cleanup。普通断言失败后仍执行该 family 的 cleanup 与 Suite Health Gate；baseline、runner/transport、restart、cleanup 或 health gate 失败，以及无法判断 cleanup/health 的情况，都会 fail-closed 地终止后续 family。Health Gate 在初始化后及每个 family 后检查 Zotero/插件响应、当前源码 sidecar ready、无未声明 operation/process、Owned State 已清理。

outer runner 在 `artifacts/test-diagnostics/system-e2e/<runId>/run-manifest.json` 写入 sanitized Run Manifest。浏览器 reporter 仍把事件发送给 scaffold，同时把同一结构化事件镜像到 loopback sink；manifest 不解析日志文本。终态为 `complete`、`aborted` 或 `incomplete`，缺少 public、typed、lifecycle、cleanup 或 health evidence 时不从日志推断通过。reporter 上报的任一用例失败（`zotero-test-fail-detail`）都会让该 invocation 失败并在 HB-03 重启前后保持，所以「用例在 family 记录之外失败」不会留下看似 `complete` 的 manifest；family cleanup 抛错记为 `family_cleanup_failed` 并把消息写进归档的 runner 输出。可发布诊断只保存 workspace-relative reference；敏感或 private-format artifact 只记稳定的 `withheld` reason code。

## Phase 1 catalog

`tests/zotero/e2e/full/302-sidecar-recovery.zotero.test.ts` 通过以下生产入口运行十五个 Phase 1 case：

| Owner | Cases           | Public entrypoint and evidence                                                     |
| ----- | --------------- | ---------------------------------------------------------------------------------- |
| `SL`  | `SL-01`–`SL-03` | plugin lifecycle、`system.shutdown`、discovery 与进程身份                          |
| `RH`  | `RH-01`–`RH-02` | public Reference refresh、typed basis outcome 与 ready state                       |
| `PA`  | `PA-01`–`PA-03` | public Workbench Topic/Index projection、真实 workflow apply 与 bounded diagnostic |
| `PM`  | `PM-01`–`PM-04` | public maintenance submit/get/continue/retry/cancel 与 durable receipt             |
| `CG`  | `CG-01`         | public Citation Graph view/rebuild 与 typed `basis_mismatch`                       |
| `HB`  | `HB-01`–`HB-03` | Host Bridge CLI mutation、`mutation get-operation` 与 note projection              |

HB-03 并发发起重启请求和 CLI 写入。runner 收到匹配的 admission 检查点并观察到宿主退出后才确认请求。若宿主未退出，测试恢复审批设置并清理本次检查点。无人值守 System E2E 遇到重复工作流输入时按拒绝处理，保留冲突复查和跳过记录。

Windows 上 PI-05 的 PowerShell 测试命令会休眠 60 秒。终止宿主后，runner 等待该宿主的 PowerShell 子进程释放工作目录，最多等待 70 秒，再复制现场并恢复测试。

PI-07 以独立的 `pi-acquisition-loop` 工作流运行交互式采集，避免与 PI-05-safe 的 Auto 恢复请求共用提交身份。PI-09 会在隔离测试配置中设置模型连接，仅在设置 `ZOTERO_PI_SYNTHESIS_TOOLS=1` 时注册。重启后由 runner 按已完成的用例 ID 裁剪，尚未执行的用例继续运行。

sidecar 提供 `reference-after-first-page` 和 `maintenance-after-admission` 两个 test-private checkpoint。`HB-03` 另在 canonical mutation durable admission 后使用一次性、operation-scoped hold；outer runner 命中 hold 后终止准确的 Zotero PID，复制当前 scaffold profile/data，并在同一 invocation 内重启该 case。所有 checkpoint 默认不 armed、等待有界并在使用后清理，不属于 capability、DTO、CLI 或 MCP surface。checkpoint marker 和内部调用顺序不作为通过证据；恢复后只断言 public canonical mutation evidence、note projection、cleanup 与 Suite Health Gate。

`HB-03` 的 `mutation get-operation <id>` 把 `<id>` 作为 canonical evidence 查询目标；它不得隐式成为请求的全局 `--operation-id`，否则观察请求会用同一 ID 创建通用 operation receipt。CLI parser 分离这两个参数的内部身份，公开命令语法与 `operation_id` schema 字段保持一致。E2E 使用当前源码 CLI，七平台发布产物的同步与 freshness 仍需单独核验。

`HB-02` 比较冲突前后完整的 canonical observation（`output.data.data`），并核对其与首次写入结果一致；CLI envelope 的 `meta.operationId` 属于每次查询请求，不属于持久化 mutation evidence。

`SL-01` 在 sidecar 自动恢复后通过默认 Host Bridge 导出合成受管文献材料，核对导出 manifest 与实际文件，再由既有 family cleanup 清理。discovery 客户端负责进程身份和健康观察。测试在默认 Host Bridge 的只读 manifest 可用后执行导出，以验证 Reverse Host 与内容 transfer 跟随新实例。定点运行可用 `ZOTERO_TEST_GREP='System E2E runner foundation|SL-01' npm run test:zotero:e2e`。真实库与 profile 仅作为隔离输入来源。

恢复进程通过 `ZOTERO_SYSTEM_E2E_RESUME_CASE` 指定所属 case，outer runner 通过 `ZOTERO_SYSTEM_E2E_COMPLETED_CASES` 传入已有终态的 case ID。实际 Mocha test 对象携带稳定 ID，reporter 从实际 grep 与 family 选择得到本次所选清单，在执行前确认清单已落盘，再从恢复进程移除已完成的 tests，空 suite 的 hooks 因此不会执行。HB-03 恢复后继续普通 Phase 2；AC-05 恢复后继续 SR-02。已经完成的 admission 不会重放。

`AC-05` 和 `SR-02` 在重启请求获确认后等待 outer runner 终止宿主，超时才记录失败。Windows 上，outer runner 会在终止宿主后核对并回收仍在运行的 ACP bridge。回收范围限于终止前已确认归属旧宿主且位于本轮隔离 data 目录的进程，因为残留进程可能占用工作区与输出管道，阻塞 scaffold 恢复。

`SR-02` 在本次测试的 workflow apply hook 入口暂停。此时生产流程已持久化 `running`，宿主终止期间 apply 不会继续写入。恢复后通过运行记录和结算事件验证中断分类及无重放。

`pending` 表示当前进程没有执行该用例，不能作为整轮失败或通过的判据。outer runner 最后输出 `[system-e2e-summary]`，按全部进程累计所选、通过、失败、允许的平台跳过和缺少证据的用例数，并打印 manifest 路径。任一先前失败、异常跳过、空选择、缺少终态或 family evidence 都使命令非零退出；只有明确声明的 `platform_unsupported` 跳过可作为终态。Run Manifest 的 `cases` 与 `summary` 保存这份逻辑运行结果。

这些 seam 跟随 System E2E 运行本身，而不是构建模式：`scripts/run-zotero-test-with-mock.ts` 已知 event sink 地址时会把它写进 scaffold 的 `test.prefs`，于是 `extensions.zotero-agents.test.systemE2EEventUrl` 在 Zotero 启动前就存在于 profile 里，插件在启动时即可判定「这是一次 System E2E 运行」并让 sidecar 暴露 test-private checkpoint。runner page 之后设置同一 pref 只是重复确认。这样 debug 构建、`main` 构建和 tag 上的 release 候选物跑同一份 catalog 时行为一致，校准证据才与阻塞 lane 的身份一致；不要把这些 seam 重新绑回 debug/构建模式。

运行全部 catalog、单个 family，或指定精确宿主：

```bash
npm run test:zotero:e2e
ZOTERO_SYSTEM_E2E_FAMILIES=HB npm run test:zotero:e2e
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/absolute/path/to/zotero npm run test:zotero:e2e
```

每次 invocation 的最终证据位于 `artifacts/test-diagnostics/system-e2e/<runId>/run-manifest.json`。默认完整运行选择 33 个 case：Index smoke、`runner-foundation-01`、十六个 Phase 1、十四个 Phase 2 与 `AF-01`；通过时 `terminalState` 为 `complete`。manifest 中的 `zoteroVersion`、platform、fixture identity、family lifecycle、cleanup 与 health 字段用于判断该证据适用的宿主和范围。`ZOTERO_TEST_GREP` 以实际 Mocha 匹配结果限定清单；`ZOTERO_SYSTEM_E2E_FAMILIES` 限定 family，保留匹配的 smoke 与 foundation，并在选择 Phase 1 family 时排除 Phase 2。

`304-authorized-fulltext.zotero.test.ts` 的 `AF-01` 使用合成网页和一页 PDF，覆盖 live task grant、原生观察与下载、HTML 假下载拒绝、canonical 附件入库及重放、跨任务拒绝、禁止远程读取、关闭登录窗后停止重弹，以及 canceled 部分成果的真实状态标签投影。它不登录机构网站，也不证明 CARSI 会话过期行为。单独运行时可用 `ZOTERO_TEST_GREP='System E2E runner foundation|AF-01'` 同时记录宿主版本与 seed 健康证据。

PA-02 同时覆盖 artifact 扫描与精确 readiness：超大 child note 被转换为有界 `resource_limited` 诊断，可独立读取的 References 和 Index 邻居保持可用。共享 readiness 仅隔离明确的 note 字节限制错误；取消、冲突和未分类 Host 故障继续失败，直接 note detail 仍执行原有大小上限。

PA-02 还通过当前源码 sidecar 读取 25 条上限的 Index 首批和指定 source
详情，并在真实 Workbench 中定位合成父行、立即展开其 160 条引用后滚动，
检查首次绘制的 reset 不覆盖展开状态、引用窗口仍有界、可见引用行前进且未
出现 `invalid_request`。只运行本次回归可设置 `ZOTERO_TEST_GREP='PA-02'`，
仍使用同一个 System E2E runner。

PA-03 通过生产 workflow loader 加载 `ZOTERO_TEST_WORKFLOW_DIR`（`workflows_builtin`）中的 topic-planner、create-topic-synthesis 与 update-topic-synthesis，并用 `executeApplyResult` 驱动真实 `applyResult` hook，经 Workflow Host facade 提交给当前源码 native client 与 sidecar：planner 输出里的 invented selector 在结构校验被拒绝且零 mutation，canonical planner 计划持久化为 Planned Topic，topic create/update hook 把嵌套 manifest、section、sidecar 文件物化为受控 assets 并持久化、读回，客户端接口不携带本地路径。sidecar 重开后的读取另由 Node native 主题变更用例验证。该 case 只使用合成的 `system-e2e:pa:03:` 隔离标识，并在 family cleanup 中删除。

Topic hook 先读取并校验 manifest 声明的 `final_output_candidate`，保留其业务字段及 `base_hashes`；物化内容资产时不再发送这个已消费的控制文件。路径检查覆盖完整请求中的 asset 文本，不仅检查顶层 bundle。

验收已发布内容时，同时设置 `ZOTERO_TEST_CONTENT_CHANNEL` 和 `ZOTERO_TEST_CONTENT_VERSION`（例如 `dev`、`0.8.10-dev.4`）。PA-03 在隔离测试数据目录调用生产内容包安装入口，验证频道及准确版本，再从安装后的 official workflow 目录加载上述工作流；安装失败或版本不符直接使该 case 失败。dev 频道需要 dev 调试构建。运行证据记录安装版本，cleanup 恢复频道偏好。

dev 发布验收只读取 configured primary feed，测试期间将 dev mirror 指向同一源，并在 cleanup 恢复；这样 GitHub 暂时不可达时不会把旧镜像当作当前交付。独立编译的测试模块沿用现有 E2E 调试态设置，结束后恢复。`ZOTERO_TEST_ZOTERO_VERSION` 填主版本（例如 `10`），实际补丁版本由 runtime 记录。

```powershell
$env:ZOTERO_TEST_GREP = 'System E2E runner foundation|PA-03'
$env:ZOTERO_TEST_ZOTERO_VERSION = '10'
$env:ZOTERO_TEST_CONTENT_CHANNEL = 'dev'
$env:ZOTERO_TEST_CONTENT_VERSION = '0.8.10-dev.4'
# 同时设置 ZOTERO_PLUGIN_ZOTERO_BIN_PATH 为本机 Zotero 10 executable。
npm run test:zotero:e2e
```

兼容矩阵 cell 的 receipt 引用 `diagnostics/` 下的 `runner.stdout.log`、`runner.stderr.log` 与 `host-facts.json`，并在运行布局被清理前落盘 `sidecar-runtime-evidence.json`。该文件记录已安装 bundle 的 target、bundleId、buildFingerprint 和缺失文件数，逐 session 记录 discovery `lifecycleState`、bundleId 是否与安装件一致、是否记录进程，以及 runtime log 的存在与大小；log 不超过 512 KiB 时另存 `runtime-logs.json`。它用于判断 cell 是否装上 sidecar、是否产生 ready session，不复制 bundle、session token 或绝对路径。cell worker 在 manifest 首次落盘时就发布 Run Manifest reference，被超时终止的 cell 因此仍能把 receipt 绑定到自己的 manifest 与日志，而不是退化成 `run_manifest_reference_missing`。

WF 门禁可用 `npm run test:zotero:e2e:workflow` 定点运行；该入口复用既有
runner，固定 offline 并选择完整 `WF` family。`npm test` 和发布 gate 的 full
层包含 WF，PR gate 在 lite 后运行 WF。CI 的独立 WF 单元使用相同 runner、
准备好的 Python/uv、固定 Skill 子模块和当前源码 sidecar；无须真实模型或
MinerU token。必需单元不会自动重试，Manifest 未 complete、失败、清理或健康
检查失败都会阻断门禁。Compatibility worker 将 skills 与代码一起链接到隔离
工作区，fixtures 仍只使用合成来源。

## Phase 2 ACP 与 SkillRunner catalog

<a id="workflow-delivery-acceptance"></a>

### 工作流交付待验收项

以下检查需要独立的部署和发布环境。记录实际平台、客户端及后端版本、包身份和运行回执。已有 WF-01 金例可继续用于离线回归。

- [ ] 使用明确声明 `skillrunner.workflow-delivery.v1` 的已部署后端，在隔离 Zotero 中验证独立任务凭据、并发交付、恢复后回执复用及后端终态。固定的 v0.7.9 仅验证了 REST 路线。
- [ ] 在预构建、XPI 与内容包匹配时，用真实 OpenCode 和 Hermes 检查跨传输查询同一回执及断开恢复，确认写回一次。Linux 源码 CLI 和本地内容包的 OpenCode 演练已完成。
- [ ] 在 Linux、Windows 和 macOS 记录多 GiB 文件传输、真实 ZIP64 解包及远程 Host 验收结果。Linux SL-01 已验证小规模 Python 导出落盘，Node 已验证小型 ZIP64 样本。

### Production Workflow happy-path capture

WF-01 离线整例限时 90 分钟。每次执行前，选库与选条目共用 60 秒时限，等待时 `current.json` 标记 `phase: "selection"`。私有 live 取证保留人工等待时间。

`308-builtin-workflow-happy-path.zotero.test.ts` 中的 `WF-01` 验证全部 20 种
非 debug workflow 的业务正确性。默认使用合成文献、MinerU HTTP peer 和
ACP peer，经真实工作流引擎、Host API、apply hook 和当前源码 Rust sidecar
串行执行。显式 `live` 模式用于私有取证，不与 ACP transport 故障测试混用。

`tests/fixtures/workflow-happy-path/contract.json` 的 `managedSkills` 记录
OpenCode 和内置 Pi 分别在真实库副本上验证过的 20 种工作流及各自的 Skill ID。
按 ID 排序并保留重复次数，空数组表示没有受管 Skill Run。每次运行核对交付回执的
执行引用、成功状态和提交 ID 唯一性。金例不保存运行时目录或回执 ID。
`offline` 单独记录合成场景的 20 篇转换、
7 篇分析、主题 fresh→stale→fresh、两篇 bundle 独立导入及四类笔记从零恢复。
金例只记录成功取证的结构契约，不包含真实标题、作者、正文、路径或数据库。
模拟后端的单独自检不替代 Zotero 中的最终 apply、归属和可读性验收。
默认及显式 offline 模式只复制合成来源，不读取 live source 或 continuation。

运行离线场景时指定实际 Zotero executable 和主版本：

```bash
ZOTERO_WORKFLOW_E2E_MODE=offline \
ZOTERO_TEST_GREP='System E2E runner foundation|WF-01' \
ZOTERO_TEST_ZOTERO_VERSION=10 \
ZOTERO_PLUGIN_ZOTERO_BIN_PATH="<Zotero executable>" \
npm run test:zotero:e2e
```

Linux 7、9、10 使用独立 invocation，不能并行共享 `.scaffold`。必须同时核对
测试通过和 Run Manifest `terminalState: complete`、WF family 的 cleanup/health
通过。工作流结果、topics、Product 和终态 receipt 是声明保留的业务结果，
在可丢弃 profile 中留作诊断；family cleanup 关闭 ACP 会话、恢复偏好并检查
宿主/插件/sidecar 和在途 operation。下一次 invocation 重新准备隔离 profile。

Review execution, final artifact contracts, apply results, ownership, readable
resources, and required workflow transitions. Agent prose accuracy and content
quality are outside this E2E boundary; minor factual or wording differences do
not reject an otherwise legal business flow. Fixtures assert structure and
observable state rather than exact generated text.

For paired MCP captures, use the same authorized dev library snapshot in
independent profiles with separate private evidence directories. Only live
deliveries on real library samples qualify for golden review. Synthetic
fixtures serve offline regression. Live staging rejects the offline
`fixture.json` marker in both fresh inputs and continuation snapshots.
Compare the source keys and per-parent PDF counts in each private import
against the same dev source before accepting evidence.
Live runs skip the foundation seed. Before the first workflow, all regular
parents must match the source import. Each private checkpoint records the
current parent keys, including legitimate ingests and restored copies.
Continuation requires that exact set before dispatch. Keep captures without
this inventory for diagnostics and start a fresh live profile.

Prepare input from the closed dev library with
`prepareWorkflowSource()` in `scripts/system-e2e/workflowSource.ts`. Its inputs
are `sourceDataDir`, `baseAttachmentDir`, and a new private `targetDir`. It copies
the source SQLite file before reading it, exports undeleted personal-library
metadata and collections, and independently copies available child PDFs to
`pdfs/`. Missing PDFs are inventoried in private `source.json` and excluded from
the sample. Do not publish this directory: it contains bibliography, source
identifiers, original paths, PDFs, and a database snapshot. Stage only
`source.json` and `pdfs/` in a separate private input directory for WF-01.

After build preflight, invoke the existing runner with:

```bash
ZOTERO_WORKFLOW_E2E_MODE=live \
ZOTERO_WORKFLOW_E2E_ROUTE=acp \
ZOTERO_TEST_HEADLESS=0 \
ZOTERO_WORKFLOW_E2E_SOURCE="<private dev library input directory>" \
ZOTERO_WORKFLOW_E2E_PRIVATE_DIR="<new private evidence directory>" \
ZOTERO_WORKFLOW_E2E_OPENCODE="<absolute opencode2 executable>" \
ZOTERO_AGENTS_CONTENT_DEV_ROOT= \
ZOTERO_TEST_CONTENT_CHANNEL=dev \
ZOTERO_TEST_CONTENT_VERSION="<verified current dev content version>" \
ZOTERO_TEST_GREP='System E2E runner foundation|WF-01' \
ZOTERO_PLUGIN_ZOTERO_BIN_PATH="<Zotero 10 executable>" \
npm run test:zotero:e2e
```

`MINERU_TOKEN` must be present in the process environment. OpenCode uses the
`opencode-v2` preset, existing credentials, and the exact raw model
`minimax-cn-coding-plan/DeepSeek-Flash`. Isolate the executable's home,
credentials and shell access. The preset's config directory alone does
not constrain shell reads. For `ZOTERO_WORKFLOW_E2E_ROUTE=pi`, omit the
OpenCode executable and supply `MINIMAX_CN_API_KEY` through the environment.
Pi uses the test provider `minimax-cn/DeepSeek-Flash` and in-process tools.
Only on a trusted Fake-IP proxy, set `ZOTERO_WORKFLOW_E2E_TRUST_FAKE_IP=1`
for the isolated Pi run. Provider teardown restores the previous preference.
WF-01 enables permission review only for its temporary Pi model configuration.
The workflow keeps its declared execution mode. An automatic Skill can pause
for a tool decision without gaining an interactive question tool. Outside
this test, automatic runs reject calls requiring approval by default.
Review each Pi request in `approval.json` before writing `reply-<index>.json`.
Include the matching requestId and either callId plus decision `approve`, `deny` or `operator_stop`,
or batchId, baseRevision and answers keyed by questionId. Resume only on
the original route. Check Host delivery and final writeback independently.
After an interrupted process, quarantine the stopped profile. Check its
backend preferences and Pi credential store for test credentials before
retaining a snapshot. Do not continue from a partially completed step with
unverified effects.

Use Host selection records for the provider and model. Agent-written model
names are informational only. For collection, topic preparation and research
export, review each `host-gate`, `host-gate run` and `host-gate submit` action.
The submit action uses `gatePayload` for the current public payload file.
For deep reading review `host-gate bootstrap` and `host-gate submit-context-request`
without extra arguments. Check the first against the prepared input and
translation handoff in `runtime/input.json`, the second against
`runtime/payloads/context-request.json`. Inspect both bootstrap and context
diagnostics. A completed rendering with `host_bridge_unavailable` demonstrates
degraded behavior only. Verify alignment, reference and graph views separately.
These actions launch the registered Python entry point directly. A normal
shell command never receives the task REST credential. Check each gate's
stage result as well as its exit status. An operator stop cancels the live
attempt and excludes it from promotion.

For the single-paper Pi ingest, compare the approved native arguments with
the frozen payload before granting the write. Save the exact native result
including the receipt digest. WF-01 checks the recorded action against the
owner's gateway and domain receipts. Verify the stopped library's collection
membership, PDF header and file bytes separately. A canceled step or a
landing-page link alone cannot satisfy this scenario.

The short offline PDFs have no bibliography. If an analysis run reports an
empty reference workset, inspect the entry count, candidate count and
`file_quality_low` before retrying. A missing workset and an ineligible
reference-free fallback block that input. Preserve the failure without
inventing citations or changing the analysis database.

The driver imports metadata and PDFs
through Zotero APIs into a new scaffold profile, installs the exact dev content
version, prepares the selected backend, and starts tag bootstrap. Combining live
capture with a gold profile, gold data, or a generic runner resume is rejected.

修复后的本地内容可通过已有 `ZOTERO_AGENTS_CONTENT_DEV_ROOT` 指定源码根目录。
此时取证驱动要求所有工作流来自 `dev-local`，在私有 catalog 中记录实际目录
与内容身份，并在 environment 中区分安装包版本与实际工作流来源；未指定时
仍要求全部来自 `official`。该选项不豁免构建前的内容包发布 freshness 检查；
隔离测试若要使用尚未发布的修复，需要当前会话明确授权相应的本地测试例外。
获准仅用源码演练时，同时设置 `ZOTERO_WORKFLOW_E2E_LOCAL_ONLY=1` 和
`ZOTERO_AGENTS_CONTENT_DEV_ROOT=$PWD`，跳过远端安装。结果只代表本地源码。

Live capture uses a visible Zotero window for native workflow dialogs and human
review. The capture test binds the initialized plugin's real `addon` and
`ztoolkit` into its own test scope, checks the Dialog constructor before starting,
and restores those references afterwards. This follows the existing real
submission-form E2E setup; it does not replace the dialog with a mock.

After diagnosing a stopped capture and receiving the user's instruction to
continue, set `ZOTERO_WORKFLOW_E2E_CONTINUE_FROM` to its private evidence root
and use a new `ZOTERO_WORKFLOW_E2E_PRIVATE_DIR`. The prior root must contain
`stopped-data/`, `stopped-profile/`, `capture-state.json`, `checkpoint.json`, and
`import.json`. Staging copies that stopped test profile into the scaffold;
successful prior steps retain their original evidence and are not invoked
again. New results belong to the new invocation. The failed prior invocation
keeps its failure verdict. Never use the real library or source profile as a
continuation snapshot.

Scaffold bundles each test independently, so the capture driver's imported
runtime services require their own environment, command, and process-control
preflights. Plugin startup initializes the plugin bundle's caches. The driver
runs the existing preflights before import and retains the private detected
command snapshot in `runtime-commands.json`.

Private `approval.json` describes a pending workflow interaction. The operator
may answer within the user's explicit delegation; otherwise wait for the user's
answer. Record the actual question and delegated decision, then write
`reply-<index>.json` containing its `requestId` and `message`; the driver consumes
that reply through the production ACP action. Each reply belongs to its current
owner and interaction. The live test has no
Mocha wall-clock limit while waiting for people; active workflow execution
still has its production timeout and a bounded capture observation window.
The capture observation window allows 90 active minutes for a composed workflow;
the production backend and dependency-preparation budgets still apply. Native
editor and explicit user-interaction waiting are excluded from that window.

Host write permissions are separate from workflow conversation turns. The live
driver records each pending `zotero-write` request as `permission-<index>.json`
and, under the user's explicit delegation, submits `approve_once` through the
production permission queue in the bundle executing the workflow and its Host
server. It verifies the local Host projection is pending before approval, then
requires an approved projection and a consumed queue entry. The initialized
plugin's separate sidebar bundle cannot resolve this test-owned queue. Approval
waits are excluded from the capture observation budget.
`autoApproveAcpPermissions` does not authorize Host writes. The CLI's approval
wait budget and the Host's default approval timeout share
`contracts/host-bridge/request-policy.json`; ordinary reads retain their shorter
budget. E2E compiles and injects the current-source CLI through
`ZOTERO_BRIDGE_CLI`; this does not refresh the governed seven-platform release.

After a successful call, inspect the private step result, public artifacts, and
`checkpoint.json` before advancing. Subsequent
`step-<nextStep>.json` files contain `workflowId`, `selectedIds`, and
`workflowParams`. These files are private test-driver requests, not a scenario
catalog. The test directory remains the membership source. The driver runs the
production selection/submission entrypoint and stops on the first failed run,
apply, invalid final artifact contract, or task outcome. Supported output repair
is recorded; a successful repaired result is reviewed by the same final business
contract as any other successful result. Capture all 20 non-debug
workflows before requesting `{"finish":true}`; the coverage check rejects an
incomplete chain. To stop between steps, send `{"pause":true}`. This deliberately
ends the invocation with `workflow_capture_paused` and a stopped checkpoint,
without admitting a fixture. For the update scenario, complete the two missing analyses
before invoking the workflow. WF-01 saves the private topic context before
and after the update and requires a stale topic to become fresh with the same
identity and a different manifest. A canceled update cannot satisfy this step.
Tag audit must publish a new snapshot covering all regular items in the library.

To rehearse note recovery, export the four analysis notes from one real
parent. Use `{"restoreNotes":{"sourceId":123,"file":"<exported ZIP name>"}}`
with that same isolated parent ID and its export in the private evidence
directory. WF-01 clones the parent without children and verifies four restored
notes. Keep the original and the clone separate during subsequent selection.

For file-based imports, `resourceInputs` maps each declared input slot to an
array of `{ "path": "relative/to/private-evidence/file", "contentType": "..." }`.
Imports with resource bindings and workflows with declared output slots use the
production Host Bridge submission path. The driver registers uploaded bytes,
binds output slots to `bridge-download`, saves the submission response, and
copies its resolved outputs into the private evidence directory. Only these
user-authorized isolated operations temporarily disable the redundant Bridge
submit approval; the previous preference is restored afterward. Agent planning
and other human decisions still use the pending-interaction reply flow above.

`current.json`, `failure.json`, run output, and the source mapping are private
diagnostics. Preserve the first failure, report the failing stage and continue
within the user's authorization. The sanitized Run Manifest retains the verdict
for that invocation. Pausing or stopping never promotes a fixture automatically.

For segmented review, trace each completed step to its original result and
checkpoint, including the parent checkpoint of each branch. Verify the dev
source snapshot, isolated parent set, prerequisites, route and Host-recorded
model. Check managed receipts against execution references, intermediate
handoffs and final apply. Verify the business outcome for every workflow,
including pass-through steps. Exclude incomplete steps and synthetic live
inputs. Count each workflow once per route. Require complete reviewed coverage
on both routes before replacing the structural contract. Keep sample counts
specific to the offline scenario and all source mappings private.

`tests/zotero/e2e/full/303-phase2-acp-skillrunner.zotero.test.ts` 包含十四个 case：`AC-01`–`AC-05`、`AO-01`、`AT-01`、`SR-01`–`SR-04`、`AW-01`、`AW-02`、`AP-01`。它们沿用上述单一 runner、Committed Seed、family cleanup、Suite Health Gate 与 Run Manifest。Linux Zotero 10 的整组运行可用：

```bash
ZOTERO_TEST_GREP='System E2E runner foundation|AC-0[1-5]|AO-01|AT-01|SR-0[1-4]|AW-0[1-2]|AP-01' \
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/absolute/path/to/zotero \
npm run test:zotero:e2e
```

ACP 进程 fixture 是 `tests/fixtures/acp/acp-composer-reply-agent.mjs`。`ZOTERO_ACP_COMPOSER_E2E_MODE` 选择 `normal`、`startup-stall`、`exit-during-turn` 或 `cancel-result-race`；`normal` 还提供 Host Bridge 手工写审批与 transcript side-channel 交错输出。`ZOTERO_ACP_COMPOSER_E2E_MODE_FILE` 在子进程启动时读取 mode，供同一 backend 配置下的 AC-05 探测与重启使用。`ZOTERO_ACP_COMPOSER_E2E_EVIDENCE` 指向本轮复制 profile 中的 NDJSON，记录 mode、PID 与请求阶段，不记录 token。

Mock SkillRunner 的 `POST /__test/handshake-delay` 设置握手延迟，`POST /__test/hold-jobs` 暂停作业终态，`POST /__test/jobs` 返回本实例的 request ID 集合。SR-03 由 outer runner 重启同一端口的 mock peer，新实例的内存请求表为空；AC-05 与 SR-02 则由 outer runner 终止准确的 Zotero 子进程，确认退出后以同一复制 profile/data 和 endpoint 环境重启。SR-02 第一次外部终止即命中 durable `apply.started`，因此未添加测试 checkpoint。所有重启证据仍在本轮 Run Manifest 中归档。

Windows 的 AP-01 另在真实 Zotero 10/Windows 上运行，检查 native Skill root 路径和材料化完成后的 readiness。PowerShell 示例：

```powershell
$env:ZOTERO_TEST_GREP = 'System E2E runner foundation|AP-01'
$env:ZOTERO_PLUGIN_ZOTERO_BIN_PATH = 'D:\Workspace\Artifact\Zotero-Skills\zotero-hosts\windows-x64\10.0.2\Zotero_win-x64\zotero.exe'
npm run test:zotero:e2e
```

没有 Windows 宿主时记录 `skipped`，不能把 Linux AP-01 结果记作 Windows 通过。Phase 2 当前不增加 CI 阻塞 cell。

## LiSongTao 金例

金例只提交去标识化结构契约：`tests/fixtures/zotero-e2e/lisongtao-v1.json`。标题、作者、路径和正文不会进入仓库。运行时把指定库与 profile 复制到 `.scaffold/test`，不会修改来源目录；副本中的 machine-bound canonical identity、sidecar executable/runtime 与旧日志会被清除并由测试实例重建。

运行前关闭使用该库的 Zotero 进程，保证 SQLite、WAL 和附件快照一致。PowerShell 示例：

```powershell
$env:ZOTERO_E2E_GOLD_DATA_DIR = "<Zotero data directory>"
$env:ZOTERO_E2E_GOLD_PROFILE_DIR = "<Zotero profile directory>"
npm run test:zotero:e2e
```

刷新与 Citation Graph 压测：

```powershell
$env:ZOTERO_E2E_GOLD_DATA_DIR = "<Zotero data directory>"
$env:ZOTERO_E2E_GOLD_PROFILE_DIR = "<Zotero profile directory>"
npm run test:zotero:e2e:stress
```

`ZOTERO_SYNTHESIS_CLOSE_CYCLES` 可覆盖压测轮数。设置金例 data/profile 目录会选择 Private Gold Source；也可用 `ZOTERO_E2E_FIXTURE=gold` 显式选择，缺少 data source 时 invocation 直接失败。未选择 gold 时使用 Committed Seed。

排查 Index 首屏性能时，可用拥有至少 100 个匹配父条目的冻结库作为 `ZOTERO_E2E_GOLD_DATA_DIR`。运行 `index-projection-01` 对应的 Index 导航用例，并设置 `ZOTERO_E2E_GOLD_ID=index-performance`。用例测一次冷打开和四次清除会话缓存的显式刷新，确认首批五条已挂载，并将耗时写入该次诊断目录的 `index-first-rows.json`。

### Windows Citation Graph close (`CG-02`)

`CG-02` 复用同一个 runner 和 `276-dashboard-synthesis-close.zotero.test.ts`，但使用独立 catalog 命令。它在临时库创建最小合成 Reference，经过公开 Graph 重建，从 Workspace 打开 Citation Graph，默认执行 30 次关闭/重开，并在最后一次关闭后等待 20 秒检查宿主与数据库。普通 `test:zotero:e2e:stress` 仍是独立的 100 轮 adjunct stress，不计入 catalog completion。

```powershell
$env:ZOTERO_PLUGIN_ZOTERO_BIN_PATH = "D:\Workspace\Artifact\Zotero-Skills\zotero-hosts\windows-x64\10.0.2\Zotero_win-x64\zotero.exe"
npm run test:zotero:e2e:cg-02
```

Zotero 9 分类使用同一命令，只替换为 `windows-x64\9.0.6` 的安装树。2026-09-18 的实际 30 轮运行分类为 `unaffected`；不得从 Zotero 10 推断该结论。同日 Windows Zotero 10.0.1 和 10.0.2 的 30 轮运行也均完成，未复现已报告的 host exit；这份 green 证据不能代替尚缺的 red 复现与根因诊断。每次运行在 `artifacts/test-diagnostics/system-e2e/<runId>/` 写入 `run-manifest.json` 与 sanitized `synthesis-close-lifecycle.json`。`CG-02` 归属 Citation Graph application；缺少可信 Windows 证据时，Windows release E2E cell 不得 promotion。

金例 refresh 覆盖真实库规模和附件扫描；超过旧 10 秒边界的确定性回归由 production-client 进程测试提供。Citation Graph 压测在最后一次关闭后额外静默等待 20 秒，并再次检查主窗口和数据库，覆盖延迟崩溃窗口。

Windows 原生取证已复现一种延迟关闭崩溃：ANGLE 释放其 D3D11 模块引用后，宿主持有的 device 继续析构；Intel ControlLib 的卸载链使 `d3d11.dll` 在析构尚未返回时卸载，随后执行已释放的代码地址。仅跳过 Sigma 主动 `loseContext` 仍复现相同异常；在同一金例和真实鼠标路径中额外持有 D3D11 模块引用，释放链仍发生而宿主保持正常。这些证据支持模块与对象生命周期不一致，尚不能确定 Gecko、ANGLE 与驱动各自的最终修复责任。

插件在创建 Windows Synthesis browser 前，通过 Gecko ctypes 从 System32 加载 D3D11，并用 `GetModuleHandleExW(PIN | FROM_ADDRESS)` 固定代码映像到进程退出；普通加载引用与 ctypes library 当次释放。该进程级保护由 `src/platform/windowsGraphicsRuntime.ts` 持有，页面和插件卸载仍照常清理 WebGL context、GPU 对象、监听和计时器。保护失败会中止页面创建。Windows PIN 的生命周期见 [Microsoft API 契约](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-getmodulehandleexw)。

修复验收必须另起未使用外部模块保活探针的新进程，从当前源码构建 XPI 和本地 sidecar，使用金例副本。先确认 Citation Graph 节点、连线已绘制且刷新完成，再以真实鼠标点击工作台 Tab 的关闭句柄，静默等待至少 20 秒并复查宿主响应和生命周期日志。仅有 canvas、Tab 消失或单元测试通过不能证明原生崩溃已消除。同名插件替换遵循卸载、整个 Zotero 退出、重启、安装的顺序；第一轮修复验收不附加调试器。

2026-10-04 在 Windows、Intel Arc A380 驱动 `32.0.101.8861`、Zotero 10.0.5 上完成三轮金例副本验收：当前源码的生产构建保留 Sigma 主动 `loseContext`，使用本地源码 sidecar，新进程没有外部保活探针或调试器。打开图谱后只读检查 Windows loader，确认 D3D11 的 `LoadCount=0xffffffff`（PIN）；三轮真实鼠标关闭后均正常，驱动模块实际卸载而 D3D11 持续驻留。首轮在用户报告后观察 23 秒，最后一轮在驱动卸载后观察 76 秒，WER 均无新增 dump。该结果只覆盖此设备和宿主版本，不能推断其它显卡、驱动或 Zotero 版本已通过验收；原始截图、loader 记录和诊断材料保留仓库外。

## 诊断产物

debug 构建会持续写入 `runtime/logs/citation-graph-crash-journal.json`。日志只保存生命周期阶段、布尔资源状态和计数；异常退出后的 active session 会在下次启动标记为 `interrupted`。压测结束时还会把日志复制到 `artifacts/test-diagnostics/citation-graph-crash-journal.json`。

Windows `CG-02` 还启用 Zotero 自带的 Mozilla Crash Reporter：`MOZ_CRASHREPORTER=1`、`MOZ_CRASHREPORTER_NO_REPORT=1` 与 `MOZ_CRASHREPORTER_FULLDUMP=1` 只注入被测 Zotero 子进程。runner 在启动前记录复制 profile 的 `minidumps` 基线，结束后只转移本轮新增的 `.dmp` 与 `.extra`，再用 CDB 对 dump 运行 `!analyze -v`、`.ecxr`、故障线程栈、全线程栈和模块清单。在线符号分析超过 60 秒或失败时，CDB 使用已缓存符号离线重试，并在崩溃证据中记录 `online_symbols_unavailable`。原始文件与 CDB 日志保存在仓库外；run-scoped 目录只写 `zotero-native-crash-summary.v1` 脱敏摘要。摘要状态为 `no_crash_observed`、`crash_captured` 或 `capture_incomplete`，后两者都会让本轮失败。CDB 缺失时 runner 在启动 Zotero 前以 `capture_incomplete` 失败。

手工复现使用同一条证据链：

```powershell
npm run start:direct -- --capture-native-crash
```

受控验收可在主进程调试控制台执行 `window.location.href = 'about:crashparent'`；预期宿主退出，摘要记录 `crash_captured`，命令以非零状态结束。

该模式要求 `.env` 同时配置 `ZOTERO_PLUGIN_PROFILE_PATH` 与 `ZOTERO_PLUGIN_DATA_DIR`，并把两者复制到仓库外的独立会话目录后再启动；来源 profile/data 不会被 Zotero 打开。CDB 默认从 Windows Kits x64 目录发现，也可用 `ZOTERO_NATIVE_CRASH_CDB_PATH` 指定；私有证据根可用 `ZOTERO_NATIVE_CRASH_PRIVATE_DIR` 覆盖，但不得位于工作区内。Windows 的 `zotero.exe` 是启动器桩，runner 按安装树路径和精确的 `-profile` 参数识别真正的宿主进程，排除 Browser Toolbox 的 `chrome_debugger_profile`。可公开分享的文件只有 `artifacts/test-diagnostics/native-crash/<session>/zotero-native-crash-summary.json`；不得上传原始 dump、`.extra`、CDB 日志或符号缓存。

### 真实桌面启动方式下的 full dump 取证

项目入口（`start:direct --capture-native-crash` 与 CG-02 runner）负责脚本启动下的取证链。真实桌面环境使用 Mozilla 原生处理器和 Zotero 专属 Windows WER 配置两条路径；终端与桌面入口的 PATH、profile 和启动器参数可能不同，因此验收必须使用当前实际安装的 Zotero。环境变量或注册表配置正确，只能证明配置已启用，不能证明崩溃时已经成功写出 full dump。

要在真实启动方式下生成 Mozilla full dump，必须把以下三个环境变量注入到被启动的 Zotero 子进程，并且不能设置 `MOZ_CRASHREPORTER_DISABLE`：

```text
MOZ_CRASHREPORTER=1
MOZ_CRASHREPORTER_NO_REPORT=1
MOZ_CRASHREPORTER_FULLDUMP=1
```

桌面图标启动时使用当前 Windows 用户的环境变量：

1. 在“系统属性 → 高级 → 环境变量 → 当前用户的用户变量”里新增上述三条（值为 `1`），确认不存在 `MOZ_CRASHREPORTER_DISABLE`。
2. 完全退出所有 Zotero 进程（任务管理器确认残留进程数为 0，否则新启动请求会转交给旧进程，旧进程不会继承新变量）。
3. 注销并重新登录 Windows，让桌面进程（explorer 启动的子进程）继承新变量，再双击桌面图标启动。
4. 复现崩溃后检查当前 Zotero profile 的 `minidumps` 目录：
   `%APPDATA%\Zotero\Zotero\Profiles\<当前 profile>\minidumps\`
   通常是一对同名的 `.dmp` 与 `.extra`。多个 profile 共存时，可读 `%APPDATA%\Zotero\Zotero\profiles.ini` 确认桌面启动使用哪一个；Zotero 10 也可能在 `%APPDATA%\Zotero\Zotero\Crash Reports\pending\` 留有等待上报的副本。

真实库与 profile 只作为只读来源，受控崩溃必须在 `.scaffold/test` 下的副本上进行，并把副本的 data 路径改为测试副本、关闭同步与自动更新。当前 Zotero profile 路径由 `%APPDATA%\Zotero\Zotero\profiles.ini` 和实际进程的启动参数核对；profile chooser 启动时，`Default=1` 不能单独证明实际使用的 profile。自然发生的桌面崩溃所产生的原始 dump、`.extra` 和 CDB 输出仅保留本机，不上传仓库或 CI。

## 用脚本查询与切换

仓库内 `scripts/zotero-native-crash-env.ps1` 查询两条路径的配置，分别启用、恢复，并验证实际 dump：

```pwsh
# 查看当前状态
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action status -AsJson

# 在普通用户终端启用 Mozilla 变量
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action enable

# 在普通用户终端准备 WER 落盘目录
New-Item -ItemType Directory -Force -Path (Join-Path $env:LOCALAPPDATA 'Zotero Agents/crash-captures/desktop-wer')

# 无副作用预览；无需管理员权限
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action enable -Target Wer -WhatIf

# 在 64 位管理员终端仅配置 WER
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action enable -Target Wer

# 检查实际生成的文件；只有完整内存转储返回退出码 0
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action verify -DumpPath 'C:\path\to\capture.dmp' -AsJson

# 在管理员终端恢复 WER 原值；在普通用户终端关闭 Mozilla 变量
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action disable -Target Wer
pwsh -NoProfile -File scripts/zotero-native-crash-env.ps1 -Action disable
```

Mozilla 操作只改变当前用户的三条变量和用户级 `MOZ_CRASHREPORTER_DISABLE`；变量改变后需要重新登录，让桌面进程继承新值。状态同时报告机器级禁用变量，机器级值不由此脚本修改。使用另一个管理员账户提权时，只执行 `-Target Wer`，避免把 Mozilla 变量写入管理员账户。

WER 仅管理 `HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\zotero.exe` 中的三个值：`DumpType=2`（DWORD）、`DumpCount=3`（DWORD）及 `DumpFolder=%LOCALAPPDATA%\Zotero Agents\crash-captures\desktop-wer`（REG_EXPAND_SZ）。首次应用前把原值、类型及是否存在备份到 `%ProgramData%\Zotero Agents\crash-capture-config\zotero-localdumps.json`；重复启用保留首次备份，关闭时恢复原值。外部修改了受管理值时，脚本以 `wer_configuration_conflict` 拒绝覆盖并保留备份，不改 WER 全局设置或其它应用的设置。`-WhatIf` 不创建备份、不写注册表或用户变量。

[微软 LocalDumps 文档](https://learn.microsoft.com/en-us/windows/win32/wer/collecting-user-mode-dumps) 明确说明该功能不支持应用自行实现的崩溃报告；因此 Zotero 原生处理器未写出时，WER 能否捕获必须实测。受控验收沿用现有启动工具，在当前 Zotero 的隔离副本中分别启用原生处理器和仅对测试子进程设置 `MOZ_CRASHREPORTER_DISABLE=1`，通过 `about:crashparent` 触发崩溃。对每轮新增 dump 运行 `verify`，并由 CDB 读取异常现场；不以文件扩展名、文件大小或“已启用”状态代替验收。`verify` 检查文件结构和 `MiniDumpWithFullMemory` 标志，小型或损坏文件退出码为 2，路径等操作错误为 1。

2026-10-03 的本机验收使用实际安装的 Zotero 10.0.5，在触发前由进程内记录确认隔离 profile 和 data 路径。Mozilla 与 WER 两条路径均生成了包含 `MiniDumpWithFullMemory` 的转储，且 CDB 能读取异常现场。WER 轮次仅在测试子进程中设置禁用变量，未改变用户或机器环境变量；验收没有附加原生调试器。原始证据保存在 `%LOCALAPPDATA%\Zotero Agents\crash-captures\desktop-acceptance-20261003-174843`，WER 文件保存在 `desktop-wer`。这项验收证明受控崩溃的两条捕获路径可用；当天自然崩溃的原生处理器失效原因仍未复现，不能据此断言所有异常都会被捕获。`status` 中的 `CaptureVerified=false` 始终表示配置查询本身不提供实机验收证据。

WER 实机验收失败时，可使用微软便携 ProcDump 对真实桌面主进程运行 `procdump64 -ma -e <pid> <本机私有目录>`。按实际安装路径和主窗口确认宿主 PID，不能使用立即退出的启动器 PID 或泛匹配进程名；每次 Zotero 重启都需重新绑定。该方式会附加调试器，只捕获附加后的未处理异常，验收时需记录其对时序的影响；不使用全局 postmortem 注册或无过滤的 first-chance 捕获。生成文件仍须验证完整内存标志和 CDB 可读性。

`zotero-plugin.config.ts` 的 `test:init` hook 在 scaffold 加载 `.env` 后解析 Zotero 二进制路径，并在 POSIX 平台生成 `.scaffold/zotero-stderr-drain.sh`，以 `exec <real> "$@" 2>>'<log>'` 把 stderr 重定向到本轮 `.scaffold/zotero-stderr.log`。脚手架只读取 stdout；headless GTK 警告写满 stderr 管道会阻塞 Zotero 主线程，使等待轮询与 Mocha 超时同时停止。所有 scaffold 测试入口共用这个 hook；Windows 保持原二进制路径。

生产构建通过 release-elision 门禁替换整个监听模块；Host 与 Synthesis 页面 bundle 均不包含 schema、消息名、文件名或持久化实现。

新增 E2E 用例时只断言用户可观察的终态、持久化结果和宿主存活性。不要断言内部调用顺序，也不要直接对金例来源目录执行写入。

## 兼容性矩阵、校准与晋级

兼容性矩阵仍由 `tests/zotero/compatibility-matrix.json` 和 `scripts/zotero-compatibility-fixture.ts` 统一规划。System E2E 不另建 runner；workflow 先构建一次插件，再按 runner 平台准备当前源码 sidecar。每个 cell 在运行前后核对插件摘要、sidecar fingerprint、lane、commit/ref 和 sidecar target，cell 内禁用重新构建。

固定 cell 如下：

| Lane            | Cell identity                                               | Families                               | 当前状态           |
| --------------- | ----------------------------------------------------------- | -------------------------------------- | ------------------ |
| PR              | `pull-request-zotero-10-linux-x64-e2e-sl-pm`                | `SL/PM`                                | blocking（已晋级） |
| main            | `main-zotero-{7,9,10}-linux-x64-e2e-sl-rh-pa-pm-cg-hb`      | 全部六组                               | blocking（已晋级） |
| release Linux   | `release-zotero-{7,9,10}-linux-x64-e2e-sl-rh-pa-pm-cg-hb`   | 全部六组                               | blocking（已晋级） |
| release Windows | `release-zotero-{7,9,10}-windows-x64-e2e-sl-rh-pa-pm-cg-hb` | 全部六组                               | blocking（已晋级） |
| PR              | `pull-request-zotero-11-linux-x64-e2e-sl-pm` | `SL/PM` | 待校准，非阻塞 |
| main / release  | `{main,release}-zotero-11-linux-x64-e2e-sl-rh-pa-pm-cg-hb` | 全部六组 | 待校准，非阻塞 |
| release Windows | `release-zotero-11-windows-x64-e2e-sl-rh-pa-pm-cg-hb` | 全部六组 | 待校准，非阻塞 |
| weekly          | 与 release 相同的八个目标，前缀为 `weekly-`                 | 全部六组                               | non-gating         |
| stress          | `stress-zotero-10-linux-x64-e2e`                            | 既有 close-stress 场景                 | non-gating         |
| manual gold     | `manual-gold-zotero-10-linux-x64-e2e-rh-pa-pm-cg`           | `RH/PA/PM/CG`                          | non-gating         |
| CG-02 Windows   | `cg-02-windows-zotero-{7,9,10,11}-windows-x64-e2e`             | close 生命周期（`CG-02` catalog 形态） | non-gating         |

`CG-02` Windows cell 与 stress cell 跑同一个 close 测试，区别只在形态：catalog 形态带 `CG-02` case identity、30 轮，并把 `ZOTERO_E2E_TRIGGER_LANE` 标为 `cg-02-windows`；stress 形态是 100 轮、无 case identity。两种形态的 env 都由 `scripts/run-zotero-e2e-stress.ts` 的 `buildSynthesisCloseTestEnvironment` 生成，compat cell 直接复用它，本机命令是 `npm run test:zotero:e2e:cg-02`（catalog）与 `npm run test:zotero:e2e:stress`。

`CG-02` 只能从 debug 构建取得证据，因此该 lane 不按校准 tag 触发：

```bash
gh workflow run system-e2e-evidence.yml --ref dev -f lane=cg-02-windows
```

它读的是 close 生命周期的 `citation-graph-crash-journal.json`（断言 `sigma-renderer-created`、`sigma-destroy-complete`、`host-cleanup-complete`），而这个 journal 属于 `citationGraphCrashJournal` 诊断组，`scripts/runtime-diagnostics-esbuild.ts` 在 `__debug_mode__ === "false"` 时把该组整体替换为 no-op stub，`tests/runtime/97` 也要求 release 变体中该组为 0 字节。插件构建形态跟随 checkout 的分支名（`zotero-plugin.config.ts` 的 `DEBUG_MODE`），校准 tag 是 detached checkout，得到的是生产构建，所以 tag 触发的 `CG-02` cell 必然只缺这一条观测通道（`c20bbe63` 的 r3 即如此：30 轮跑完、431 条生命周期阶段、`final-close-idle-survived` 宿主与数据库均存活，断言仍读到空文件）。在 `dev` 分支上分派则构建 debug 变体，journal 存在。这份证据描述 close 生命周期逻辑，不是 release 形态产物，2026-09-18 的 Windows 30 轮分类同样来自 debug 构建。

catalog 形态把 entry 固定为 close 用例本身，所以发布 `zotero-compatibility-host-facts` 的 foundation 用例不会运行，而 compatibility receipt 正是靠这份事实判定 cell；`276` 因此在自己的 catalog 分支里、close 循环之前发布同一事件。改变该 lane 的 entry 或 case identity 时必须同时保住这份发布，否则 receipt 会以 `host_facts_missing` 拒绝整轮。同一原因也让断言依据必须走 run-scoped 目录：Zotero 进程里的默认诊断目录是平台 temp 目录，没有 workflow 会归档它，所以 crash journal 由 harness 经 `ZOTERO_SYNTHESIS_CLOSE_CRASH_JOURNAL_PATH` 指到 `artifacts/test-diagnostics/system-e2e/<runId>/`，与 `synthesis-close-lifecycle.json` 并排归档，断言依据本身因此可复查。

查看规划或在本机运行单个 cell：

验证旧版 XPI 到候选 XPI 的隔离 profile 升级时，可将
`ZOTERO_COMPAT_PREVIOUS_XPI_PATH` 指向同一插件 ID、兼容目标 Zotero 版本的
本地旧版 XPI，再运行 `xpi-smoke` cell。测试先安装旧版，再安装构建根中的
候选 XPI，并核对插件版本与无关 profile 文件。缺少该环境变量时保持普通
安装烟测路径；升级结果仍须以 cell receipt 的源码及 XPI 身份判断是否可计入验收。

```bash
npm run test:zotero:compatibility:plan -- --gate main --json

ZOTERO_COMPAT_LANE=main npm run test:zotero:compatibility:prepare -- \
  --build-root="$PWD/.scaffold/build"

ZOTERO_COMPAT_LANE=main \
ZOTERO_COMPAT_FAMILIES=SL,RH,PA,PM,CG,HB \
npm run test:zotero:compatibility:run -- \
  --target=zotero-10-linux-x64 \
  --mode=behavior --suite=full --domain=e2e \
  --build-root="$PWD/.scaffold/build"
```

PR 与 main 由 `.github/workflows/ci.yml` 的 `CI` workflow 执行。规划把 blocking cell 拆成 E2E 与非 E2E 两个矩阵：长期存在的 blocking cell 使用 `build` 产出的普通插件构建；已晋级的 E2E cell 则由 `zotero-compatibility-e2e-blocking` 执行，下载 `prepare` 写出的候选物（staged sidecar 加 `compatibility-artifact-identity.json`），并按 planner 给出的 family grouping 与 fixture scale 运行。这条 lane 不带 `continue-on-error`，候选物缺失会直接失败而不是静默跳过；没有 promoted cell 时它的空矩阵整条跳过，因此既有 blocking cell 的关键路径不受 sidecar 准备影响。

CI 也接受 `workflow_dispatch`：输入 `gate`（`pull-request` 或 `main`），走同一条 planner 路径解析并运行该 gate 的真实矩阵，用于复核晋级与校准，不产生任何发布。该入口依赖 `ci.yml` 已在默认分支注册。

tag 发布由 `.github/workflows/release.yml` 的 `Release` workflow 执行：先生成唯一 `release-candidate`，再为 Linux/Windows 准备 sidecar 并完成 release compatibility jobs，promoted release cell 由 `release-compatibility-e2e-blocking` 用对应平台的候选物执行，最后 `create-release` 下载同一候选物发布；`npm run release` 只校验 XPI，不重新构建。`create-release` 要求 promoted lane 成功或整条跳过（六个 release E2E cell 全部晋级后不再有跳过的情况），promoted cell 失败则不会发布。main 证据不能替代 tag-bound release 证据。

scheduled 与手工证据由 `.github/workflows/system-e2e-evidence.yml` 的 `System E2E Evidence` workflow 执行。周日 cron 是 weekly，周三 cron 是 stress；`workflow_dispatch` 可显式选择 `weekly`、`stress`、`manual-gold` 或 `cg-02-windows`（后者按上文必须在 debug 分支上分派），weekly/stress/manual-gold 也可在 workflow 尚未进入默认分支时改用 tag 触发。manual-gold 从 repository variables `ZOTERO_E2E_GOLD_DATA_DIR` 与 `ZOTERO_E2E_GOLD_PROFILE_DIR` 读取 runner 上的只读来源，未配置或路径无效时该 invocation 必须失败。CG-02 只在 Windows target 上运行。它们都不提供 release authority。

新 workflow 尚未进入默认分支时，用 `e2e-calibration-pr-*`、`e2e-calibration-main-*`、`e2e-calibration-release-*` tag 从该 tag 指向的提交启动非发布校准。每个 lane 创建三枚唯一 tag，分别保留三个独立 workflow run；每次 push 最多包含三枚 tag（建议同一轮各推 PR/main/release 一枚），超过三枚时 GitHub 不创建 tag push workflow run。`CG-02` lane 不用 tag，因为它需要 debug 构建（见上文），tag 是 detached 的生产构建。workflow 只选 planner 中的 E2E cells，release 校准包含 Linux/Windows，但不调用 `npm run release`，也不产生发布 authority。

每个 prospective blocking cell 需要三个独立 workflow run 的完整、干净 manifest。三轮必须具有相同的 Zotero target/version、runner OS/image、family grouping、fixture scale、sidecar startup model 和 invocation/profile model，并使用不同 workflow run、run ID 与 profile identity。`complete` 终态、所有 family 通过、cleanup/health 通过、无残留 process/port/lock 缺一不可。普通源码 commit、插件摘要、sidecar fingerprint 或 fixture revision 的变化本身不清零校准 identity。

分组只看三轮中最大的干净耗时；候选阈值依次为 PR 15 分钟、main 30 分钟、release 45 分钟、weekly/stress 60 分钟、manual-gold 90 分钟。这些值不写入产品 timeout。超过阈值时先拆为 `SL/RH/PA/PM/CG` 与 `HB`，仍超限才拆为 `SL/PM`、`RH/PA/CG`、`HB`，不得拆开 family。

晋级是对 `E2E_PROMOTION_STATE` 中单个 cell 的显式代码修改；没有自动晋级，也不要求无关 cell 同时晋级。评审 PR 应列出三份 workflow artifact 中的 compatibility receipt、Run Manifest reference、最大耗时和校准 identity。Windows release cell 还必须有可信且通过的 `CG-02` 证据，以及实际运行得到的 Zotero 9 分类；按上文，该证据只能在 debug 构建上取得，评审需显式接受这一形态差异。条件不全就保持 `false`。三个 Windows release cell 已在 2026-09-21 按此晋级：`CG-02` 有三轮独立 clean 的 debug 形态记录（`35536870507`、`35537952970`、`35538238432`，九格 receipt 全 `passed`、manifest `complete`、journal 归档），Zotero 9 分类沿用 2026-09-18 的 `unaffected`，两项评审结论均已接受。晋级后该 cell 进入对应 workflow 的 promoted lane，从候选物执行并成为硬门禁。

只有 weekly 允许自动诊断重跑。第一次非通过后，`weekly-run` 以新 profile、新 run ID 和 `predecessorRunId` 完整重跑该 cell 一次，两份 manifest 分开保留；后继通过记为 `intermittent`，再次失败记为 `persistent`，两种情况 workflow 都保留第一次失败。PR、main、release、stress 和 manual-gold 不自动重跑。

## 首启行为与外部浏览器

Zotero 每次在“新 profile 的首次启动”都会打开 `https://www.zotero.org/start`，而且不是开在 Zotero 内部：`ZoteroPane` 的 `loadURI` 对普通 http(s) URL 直接调用 `Zotero.launchURL()`，也就是丢给系统默认浏览器，表现成一枚新标签页。开关是 `extensions.zotero.firstRun2`——启动时为真才打开，随后 Zotero 自己把它置回 false。测试每轮都从新 profile 起步，所以这条路径每次都会命中。

`zotero-plugin.config.ts` 的 `ZOTERO_TEST_FIRST_RUN_PREFS` 把 `firstRun2`、`firstRunGuidance`、`firstRunGuidanceShown.readAloud` 固定为 false，并由 `test.prefs` 注入到测试 profile；本地启动路径（`npm run start` / `start:direct`）用的是 `.env` 指定的开发 profile，不受这套注入影响。

项目级 scenario catalog、risk、ownership label、regression admission、quarantine 与 promotion 规则以 OpenSpec 的 `system-e2e-strategy` 为语义事实源；目录成员关系仍是执行事实源。五个实现 change 严格串行。`300-lisongtao-gold.zotero.test.ts` 与 `276-dashboard-synthesis-close.zotero.test.ts` 保持原位置和命令，相似性本身不会把它们改标为 catalog case。
