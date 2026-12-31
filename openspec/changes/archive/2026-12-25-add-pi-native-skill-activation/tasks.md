# Tasks

**实现开始或上下文压缩后先读这里。** 打开 [提案](proposal.md)、[设计](design.md) 和当前任务对应的增量规格。以用户最新明确决策和 change 正文为准。摘要、勾选状态和示例不能替代契约。先查看当前工作树、既有改动和下方进度记录，确认已通过与未通过的验证，再从第一项未完成任务续做。遇到与已确认决策冲突的实现，应先定位偏差，不得通过缩减验收范围或改写描述来迁就实现。

每项按现有公开行为先复现失败，再最小实现并复测。相关证据通过后才勾选。每组结束或移交前更新文末记录，保留任务号、涉及文件、验证命令、结果与余项。已有用户改动和并行 change 必须保留。涉及文件写入时先读 `docs/components/runtime-persistence-governance-ssot.md` 的 Safe Operation Paths。

| 决策 | 权威增量规格 | 任务 | 验收重点 |
| --- | --- | --- | --- |
| D1 目录 | [激活](specs/pi-native-skill-activation/spec.md) | 1 | ID 与原生 description，无替代源 |
| D2 激活 | [激活](specs/pi-native-skill-activation/spec.md) | 2、3 | owner 隔离、先提交后授权、同轮生效 |
| D3 主包 | [运行](specs/pi-skill-run-integration/spec.md) | 3 | 自动激活、辅助包不接管结果、Pi 脱离 ACP 物化 |
| D4 指令 | [上下文](specs/pi-turn-preparation/spec.md) | 4 | 完整正文一次，压缩、恢复和预算 |
| D5 包内只读 | [原生工具](specs/pi-trusted-native-execution/spec.md) | 5 | 虚拟路径有界，真实目录仍受限 |
| D6 Shell | [原生工具](specs/pi-trusted-native-execution/spec.md) | 6 | 单包绑定、审批、运行时和物理结算 |
| D7 恢复 | [激活](specs/pi-native-skill-activation/spec.md) 与 [运行](specs/pi-skill-run-integration/spec.md) | 2、4、7 | 版本漂移、重启、旧记录和独立故障 |

## 1. 有效目录与原生描述

- [x] 1.1 扩展 `tests/tooling/106-plugin-skill-registry.test.ts`，通过注册表公开结果验证用户覆盖、开发优先级、debug 可见性、保留 ID、缺失描述及成功／失败／成功隔离。用合成 Skill 将 runner 与原文故意设为不同，检查误选来源会失败。
- [x] 1.2 修正 `src/modules/workflow/catalog/pluginSkillRegistry.ts` 的单行解析，复用已有 YAML 能力。覆盖带引号、转义、注释、多行折叠与保留换行、非英文、长描述和嵌套同名键。断言合成标量的完整值，禁止锁定真实 Skill 文案。复跑 106 和既有共享目录测试。
- [x] 1.3 在两入口共用的目录投影验证稳定顺序、缺失描述只显 ID、无路径和重复枚举、无系统扫描。记录代表性目录的估算输入量，不设固定 token 门槛。更新 `docs/components/plugin-skill-registry-and-acp-compatible-ssot.md`，对照样例确认来源和可见性规则。

## 2. 激活事实、权限发布与恢复

- [x] 2.1 在 `tests/runtime/241-pi-owner-persistence.test.ts`、`274-pi-owner-recovery.test.ts` 复用已有 owner 和恢复入口，验证 D2 最小持久事实、稳定激活顺序和 owner 隔离。落实到 `piOwnerPersistence.ts`、`piTranscriptStore.ts` 等现有持久化边界，确保历史投影不把控制内容重复当消息显示。
- [x] 2.2 用注册表和已有资源清单实现共享激活。模拟并发重复、提交前取消、提交后响应中断、共享写入失败及单包失败后继续激活。检查不产生部分授权、重复准备或脚本重放，既有成功事实保留。核验快照配额、路径预算与 owner 清理。
- [x] 2.3 用同 ID 覆盖、更新、删除、恢复原包和新 owner 测试 D7。确认旧指令可恢复，旧授权不能指向替换包。更新 `docs/dev/pi-runtime-acceptance.md`，记录身份验证、重启证据和单包失败恢复方式。

## 3. Conversation 与 Workflow 接线

- [x] 3.1 在 `piConversation.ts` 和 `piSkillRun.ts` 通过现有 Gateway 提供 `skill({name})`。扩展 `tests/runtime/245-pi-tool-gateway.test.ts`、`256-pi-conversation-integration.test.ts` 和 `270-pi-skill-run-integration.test.ts`。覆盖未知 ID、附加路径、重复调用、同批过早读取、下一次调用成功，以及无额外结果提交或子代理权限。
- [x] 3.2 经 `skillRunPreparation.ts` 已有 materialize 入口提供 Pi 直接准备路径。用 `tests/acp/271-skill-run-preparation.test.ts` 证明无 ACP 目录也能运行，不新增共享树、wrapper 或包副本。复跑 ACP 兼容与 SkillRunner 准备回归，检查主输入和结果契约未漂移。
- [x] 3.3 用 270 验证首次请求已有主包指令、run 指令、必要运行时和冻结输出契约。激活冲突辅助包后仍按主包提交一次，验证写回归属以及跨序列工作区隔离。用旧 prepared 记录验证无激活事件的恢复和缺失证据的安全失败。
- [x] 3.4 在注册表与 ACP 兼容文档明确 Pi/ACP 准备分工，在 `docs/dev/pi-runtime-acceptance.md` 记录两种入口的完整模型调用轨迹。用合成记录核对无伪造主包工具调用或额外模型选择请求。

## 4. 上下文和 Compact

- [x] 4.1 在 `piTurnPreparation.ts` 及两个 owner 的 `prepareInvocation` 合并已提交激活，不重建工具权限。用 `tests/runtime/247-pi-turn-preparation.test.ts`、256、270 捕获实际 Provider 输入，核对首次、同轮后续、重复激活、相同正文不同身份和多包顺序。完整指令出现一次，工具消息配对合法。
- [x] 4.2 覆盖手动、自动、连续压缩、旧 compact 提交竞争、等待审批后继续及重启。让旧工具结果完全离开尾部，核对指令和主契约仍完整，普通文件内容未进入控制指令，其他 owner 无泄漏。
- [x] 4.3 校验固定预算、工具、附件和输出预留。可回收历史时成功；新增包放不下时保留原集合；缩小模型窗口后已有内容放不下时阻止派发。更新运行验收文档，提供压缩前后内容身份与预算证据，禁止记录真实正文。

## 5. skill:// 只读资源

- [x] 5.1 用 `tests/runtime/248-pi-trusted-native-execution.test.ts` 和 245 通过真实原生定义验证工作区读、已激活包读和未激活拒绝。将清单成员与真实文件身份校验接入 `piTrustedNativeExecution.ts` 的分类及执行路径，确认普通绝对路径仍拒绝，安全原因可供模型恢复。
- [x] 5.2 表驱动覆盖编码穿越、Windows 盘符、链接替换、清单外文件、包间混淆、二进制及超限输入。验证 write/edit、附件暂存、结果提交拒绝虚拟路径，原文件和已有快照不变。
- [x] 5.3 在已有受限工具上验证 ls/find/grep 的虚拟目录、返回路径、ignore、分页或截断、取消和无子进程行为。核对 trusted/restricted 原有工具集合。更新工具说明和运行验收文档，用 tag-regulator 的参考文件及脚本作正例。

## 6. 显式 Shell 绑定

- [x] 6.1 扩展现有 Bash / PowerShell 定义和调用校验，复用 `acpRuntimeDependencyWrapper.ts` 的受管解释器准备。用 248 验证按调用绑定、无声明的非 Python 包、主包原有默认环境、无效显式绑定拒绝、无跨命令变量泄露。不得增加脚本工具或字符串改写。
- [x] 6.2 在 245、248、270 中验证命令原样传输、含空格的路径、相邻资源、工作目录、长命令、缺少解释器、无 Shell 证明与权限拒绝。核对审批时和执行前的包身份，包替换后旧批准失效，未授权执行不启动进程。
- [x] 6.3 扩展或复用 `tests/runtime/276-pi-physical-execution.test.ts`，确认 Shell 继续独占运行、明确失败后继续、取消或超时后状态未知时不重放、不重叠。更新 `docs/dev/pi-runtime-acceptance.md`，核对两平台示例和原生 Shell 仍无系统沙箱的边界。

## 7. 跨入口验收与交接

- [x] 7.1 在现有 Zotero 验收入口复用 `tests/zotero/core/lite` 的 281、282、286、288 和既有 E2E 基础设施。用隔离测试数据验证 Conversation 主动激活和 Workflow 自动激活，再读参考资料、执行归一化、压缩、重开、提交并确认写回。按项目规则记录 Windows PowerShell 与 Linux Bash 的实测或未验证项，禁止把 mock 当实机结果。

2026-12-25 补验使用 Windows Zotero 10.0.2 隔离测试库、临时加载的开发插件、合成输入和固定模型响应。281、286、288 与未提交诊断共 34 项通过。282 与面板选择共 4 项通过。补充实机探针在两次压缩并重开后再次读取 tag-regulator 的参考文件成功，只有一条激活记录。

Conversation 主动激活、PowerShell 调用归一化脚本去重排序、Workflow 主包自动准备、literature-analysis 解释器初始化、结构化错误提交及成功后的 apply/ack 回执均通过。未在 Linux Bash 上重跑，未使用真实文献执行完整写回。下文为先前阶段记录。
- [x] 7.2 按项目既有 tsx/mocha 入口运行上述 Node 测试与 `tests/workflows/builtin-skill-request-contracts.test.ts`。运行类型检查、受影响文件 lint 和格式检查、`git diff --check`、`openspec validate add-pi-native-skill-activation --strict`。若执行插件构建，先遵循项目 build preflight。记录命令、环境、结果和任何缺口。
- [x] 7.3 逐行核对 D1–D7 与四份增量规格的每个场景，在下方汇总对应测试或脱敏证据、失败和待验证项。确认没有额外描述源、wrapper、脚本工具、外部根授权、子代理提权或审批旁路，记录偏差后再判定是否具备交付条件。

## 续做记录

已进入实施阶段。后续每次交接追加一行，已有证据失效时标明重验原因。

| 任务号 | 文件或行为 | 已运行命令与结果 | 未解决问题及下一步 |
| --- | --- | --- | --- |
| 1–6 首轮 | 注册表、prepare、两个 coordinator、activation、turn、gateway、native | tsx/mocha 106、241、245、247、248、256、270、271、274、276、304 与 builtin-skill-request-contracts 共 380 通过，107/110 共 210 通过，tsc --noEmit 无报错 | 继续验证恢复、审批、配额、虚拟路径与文档。 |
| 7.1 | 三个 Skill gitlink 与工作树一致 | npm run check:content-package-release -- --current-branch 通过内置合约校验，但 dev GitHub feed 与本地包语义不一致 | 预检阻止构建，未发布内容包，不得以 Node 测试代替实机。 |
| 1、3 | 注册表、Pi 两入口、准备与 SSOT 文档 | 本地 tsx 加载 16 个非调试 official 包，按生产投影拼接为 4896 字符。createPiNativeEstimator 对比空目录增加约 1399 tokens，0 条错误。106、270 定向通过 | 估算方式与设计时 o200k_base 不同，无 token 门槛。 |
| 2、4 | owner 事件、turn、会话恢复 | 241、247、256、274 覆盖 CAS、同批重复、两次手动 compact、自动 compact、审批、重开、原包替换、预算和持久化故障。连续压缩后工具内容离开历史，正文仍一份。 | 解释器只在当前 owner 进程内缓存，恢复后需显式重调 skill 准备 Python，无重复激活事件。 |
| 5、6 | native、gateway、runtimePersistence、运行验收文档 | 定向 14 通过，另有审批续接和链接隔离 2 通过。Windows PowerShell 使用共享 uv Python 与临时合成 JSON 调用 tag-regulator，重复标签去重排序正确。 | 这是脚本冒烟验证。286/288 已接入，真实宿主和 Linux Bash 待验。 |
| 7.2、7.3 | Windows Node 定向回归、静态检查及场景复核 | 首次合并运行 596 通过。调整父目录 ignore 和子代理隔离后复跑 248、256、270、304 共 113 通过。类型、lint、格式、差异和 OpenSpec 严格校验均通过。 | 7.1 仍开放。未构建插件，未在 Zotero 7/9/10 或 Linux 实测。 |

### 验证入口

```powershell
node_modules/.bin/tsx.cmd node_modules/mocha/bin/mocha --require tests/setup/zotero-mock.ts --timeout 60000 --reporter dot --exit "tests/runtime/{189,241,245,247,248,256,270,274,276,304}-*.test.ts" "tests/tooling/106-*.test.ts" "tests/acp/{110,271}-*.test.ts" tests/workflows/builtin-skill-request-contracts.test.ts "tests/skillrunner/107-*.test.ts"
node_modules/.bin/tsc.cmd --noEmit --pretty false
git diff --check
openspec validate add-pi-native-skill-activation --strict
```

另对本 change 涉及的 TypeScript 文件运行 `eslint`、`prettier --check`。测试编号对应以上文件。下表按四份规格各自的场景顺序编号，区分自动验证、代码核对与待验行为。

| 规格与场景 | 验收依据 |
| --- | --- |
| 激活 1–3，来源竞争、原文、缺失与隔离 | D1，106 验证覆盖、保留 ID、debug、嵌套键、多行、转义、非字符串、坏 YAML 和链接包隔离。256 观察长描述、稳定顺序、无 runner 文案及路径。 |
| 激活 4–6，主动调用、并发依赖、无效或中断 | D2，256 真实 Gateway 同批两次激活只写一条，早读拒绝，下一批成功。错误 ID、额外路径参数、274 的取消、包替换和超预算均不授权。 |
| 激活 7，存储失败 | D2，274 先成功、单包失败、再成功，共享写入失败后禁止继续投影。激活正文受 transcript 单条 1 MiB 限制，随原 owner 清理，无独立包副本。 |
| 激活 8–10，更新移除、提交后中断、共享工作区与委派 | D7，256/274 以提交事实重建，替换后保留原指令但拒绝访问，恢复原包后可用。缺失条目与来源不符走同一拒绝分支。270 序列工作区、274 同目录不同 owner、304 子代理工具及路径边界。进程强杀仅用持久事实重建模拟。 |
| 运行 1–2，主包与冲突辅助包 | D3，270 通过默认准备路径，在首次模型响应即读主包，辅助包不能改变原契约，提交与写回沿用原 owner。生产请求契约检查 44 个边界。真实文献到标签的完整序列仍待实机。 |
| 运行 3–4，ACP 不可用、旧 owner | D3/D7，271 用不可建目录验证直接准备。107、110 覆盖外部兼容行为。270/274 及 `load` 核对 prepared 快照摘要，主包无需新增事件，缺少必要事实不能重放。 |
| 上下文 1–3，同轮、压缩、恢复与批准 | D4，256 核对实际模型输入、工具配对、同正文不同 ID、审批续接和两次手动压缩。247 自动压缩保留主辅两块，241 拒绝过期提交，270 核对冻结契约。 |
| 上下文 4–5，新增超限、窗口缩小 | D4，247/274 计入常驻块和必要尾部，超限不提交。256 缩小到 512 后返回预算错误，模型调用数不变。 |
| 原生 1–3，越界、歧义编辑、工作区回归 | D5，248 维持规范路径、编辑唯一性、分页、大小上限和附件快照边界。工作区已有图片通道保留，包内图片拒绝。 |
| 原生 4–6，同包资源、逃逸、只读 | D5，248/256/270 覆盖授权、特殊字符、越界、普通路径拒绝及替换。106 拒绝链接并按字节检测二进制变化。248 验证写入、附件和产物暂存拒绝，核对 `artifactManifest.isAllowedArtifactPath` 拒绝 URI。 |
| 原生 7–8，大目录与包内受限搜索 | D5，248 核对进程内搜索、清单、忽略、截断和虚拟返回路径。取消检查覆盖遍历及逐行匹配。 |
| 原生 9–11，切换绑定、缺省与不可用、命令原文 | D6，248 验证主包 Python、绑定切换、无解释器、无效绑定、空格和长命令。274 复验重启仅恢复授权事实，显式重调才重新准备解释器。 |
| 原生 12–13，审批与结算、受限执行 | D6，245/248 复核授权摘要及执行前身份，276 核对物理结算和未知状态，304 子代理无 Shell。未增加脚本工具、命令改写、外部根授权或审批例外。 |
