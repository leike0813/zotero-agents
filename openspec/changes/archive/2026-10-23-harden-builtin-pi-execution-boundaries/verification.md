# Built-in Pi Agent Runtime 审计与开发验收

## 范围与判断

审计固定基线为 `4617a1d90...b76171955`（当前分支与 `dev` 的 merge-base 到实施前 HEAD）。本分支已建立独立的 Conversation/Skill Run owner、项目自有 JSONL 历史、冻结模型选择、Gateway 授权、生命周期 lease、物理执行证据及浏览器运行时边界。方向合理，现有行为测试覆盖面也较广。

实现的主要弱点集中在边界组合：单个模块已有正确机制，但部分入口没有使用它，测试又经不同于生产的组合路径验证。另一类问题是两个 owner 重复维护事件到历史的映射，导致相同缺陷同时出现。评估为“架构基础良好，关键失败与续跑路径需加固”；修复前不宜仅凭大量正常路径测试判断已具备发布质量。

本轮只做开发验收，不替代 `verify-builtin-pi-runtime-release` 的 C20 验收，不改写历史数据、凭据、发布矩阵或已有 receipt。代码保持未提交。

## 已确认问题与处理

| 严重度 | 问题及触发条件 | 处理与验证边界 |
| --- | --- | --- |
| P1 | `invocation_started` 的异步 canonical callback 拒绝被吞掉，Provider 仍执行；同步 terminal callback 抛错可使结果永久等待 | Runtime await canonical callback；失败停止后续执行；terminal sink 失败仍交付一次安全失败。同步/异步、开始/消息/终态回归 |
| P1 | Skill Run 等待审批后已释放原 lease；批准使用独立 signal，在 lifecycle 已关闭时仍能派发 | 短串行命令保留 owner 执行权；审批效果在队列外取得剩余预算 lease，并绑定取消、deadline、物理结算 |
| P1 | 两个 owner 的迟到工具结算回调吞掉 canonical 写入错误，使 Gateway 在缺少持久证据时误判 settled 并释放物理容量 | 移除吞错，使 Gateway 保留 unknown hold；合成损坏历史测试先复现误释放，再验证写入失败仍占用容量 |
| P1 | 生产 MCP 使用普通 definitions，只有测试包装函数携带 hidden catalog digest | proxy 的通用 identityDigest 持有隐藏目录身份；删除包装函数及专用 Gateway 输入。生产组合测试验证旧审批不能执行 |
| P2 | Conversation 审批准入在清理块外失败，留下 busy/abort 状态 | 准入纳入清理，未派发时保留 pending；拒绝审批不占执行槽，后续推理重新准入 |
| P2 | Provider 自动重试增加计数却未检查上限，并将持久化错误误报为次数耗尽 | 普通和重试共用准入；先记录前次 terminal/usage，再判断下一请求。上限为一时拒绝重试且保留前次用量 |
| P2 | ChatGPT quota/auth 安全错误码不在 Runtime 白名单和分类表中，降为可重试 model_failed | 类型、白名单、分类取自同一模型失败策略，保留非自动重试语义 |
| P2 | 默认尾页从 count-window 前部向后读，字节上限触发时遗漏最新条目 | 从尾部选择同时满足 count/UTF-8 bytes 的后缀，显式 cursor 仍向前读取。六个约 900 KiB 条目返回 e3–e6 |
| P2 | 只有 provider incomplete 保存部分文本；失败、断流、取消后重载丢失已显示内容 | 共用 turn recorder 保存 incomplete-visible，测试覆盖失败/断流、可见后取消及正常上下文排除 |
| 性能 | 每次 fact append 重复完整扫描，再整体重写索引；两个 owner 重复转换消息/终态 | transaction 范围复用一次完整校验，关联 facts 批量提交；校验索引前缀后增量追加，损坏时重建 |
| P2 | Workspace 固定展示全部 reasoning 级别，Skill Run 只保存选择到下一轮才验证 | 从选中目录模型投影支持级别，选择在持久化前验证；不改变 durable snapshot 格式 |

另有两个接口层风险一并修复：执行时限原先不参加 descriptor identity；Web 同批同 URL 的私网授权通过 Map 被第一个调用消费。时限采用规范化有效值绑定，Web 仅从当前调用的可信授权键取得原始 origin。后者在当前生产 owner 不提供常驻 local-network grant 的前提下是潜在组合缺陷，不夸大为已复现的生产事故。HTTP 层仍须独立验证 DNS、redirect 和目标范围。

## 实现边界

- `piRuntime.ts` / `piFailureContract.ts`：canonical barrier、可观察终态、重试准入、安全错误策略。
- `piConversation.ts` / `piSkillRun.ts` / `piOwnerTurnRecorder.ts`：审批生命周期、统一 canonical 转换、部分输出；owner 继续负责工作流、UI、结果封存和恢复。
- `piToolGateway.ts` / `piMcpToolSources.ts` / `piBrokeredWebTools.ts`：通用目录与时限身份、逐调用授权上下文。
- `piOwnerPersistence.ts` / `piTranscriptStore.ts`：锁内 inspection 复用、批写、索引增量维护与有界尾页。格式和 canonical authority 不变。
- 模型配置与 Workspace：能力投影和保存前校验；高频 transcript 不进入 chrome signature。

## 验证记录

实施前：相关 Pi/assistant/workflow 测试 663 通过，1 个已有失败（用量详情精确列表）；`tsc --noEmit` 通过。该用例未包含后来合法增加的 input/output/cost 行，需要改为语义包含断言。

开发过程已观察 red → green：canonical callback 六个组合、调用次数为一的物理重试、quota/auth 错误、关闭准入后的 Skill Run 审批、超大尾页、失败/断流部分文本、重复私网 URL、MCP 生产身份与时限变更。取消检查以 UI 真正发布片段为触发点，避免把 Provider 缓冲区数据误当成用户已经看到的内容。

所有测试都使用合成数据或现有隔离 runner。最终复核还发现拒绝审批后的 Gateway 创建早于后续推理的 lease，已在准入后重新绑定；新增用例验证拒绝不产生效果，后续工具的物理执行仍占用容量。

最终源码的完整相关套件为 690 passing（47s）：

```sh
node_modules/.bin/tsx node_modules/mocha/bin/mocha \
  'tests/runtime/*pi*.test.ts' \
  tests/assistant/258-pi-workspace-publication.test.ts \
  tests/workflows/274-pi-workflow-reservation.test.ts \
  --require tests/setup/zotero-mock.ts --timeout 15000 --reporter dot --exit
```

持久化 27 项、Runtime/Gateway/MCP 132 项、Web 25 项的专项组合也通过。审批新增测试验证关闭准入无效果、Conversation 保持待审批，以及取消在实际工具结算前返回但保持物理容量占用。`npm run check:pi-mcp-browser-bundle` 通过，MCP 浏览器包 1,036,317 B，插件导入图不含 legacy MCP SDK。

最终检查：

| 检查 | 结果 |
| --- | --- |
| `npm run build` | 通过，包含生产打包、共享 Synthesis 包检查和 main/sidebar/dashboard/synthesis TypeScript 检查 |
| 改动 TypeScript 文件的 `prettier --check` / `eslint` | 通过；benchmark 工件通过格式检查及独立执行，按仓库默认规则不纳入 ESLint |
| Workspace chrome / region-collapse（192、200） | 103 passing（11s），保持 managed region 与 transcript DOM identity 约束 |
| `npm run check:pi-mcp-browser-bundle` | 最终源码通过 |
| `git diff --check` | 通过 |
| `openspec validate harden-builtin-pi-execution-boundaries --strict` | 通过，使用本机全局 OpenSpec CLI |

### Linux Zotero 开发验收

使用现有 `npm run test:zotero:e2e` runner、committed synthetic seed、隔离 `.scaffold/test` 和当前源码编译的本地 Synthesis sidecar；未修改真实库。首次执行完整 Pi 定向组：foundation、公共设置入口及 PI-01–PI-05 通过，PI-05-safe 失败。失败堆栈停在 `buildPiLocalNetworkAuthorizer → Zotero.Prompt.confirm`，自动恢复等待本地端点授权，测试期限内未产生 succeeded outcome。这是尚未完成的实机行为验收，未绕过授权、未改测试断言；记录为 `15a827b6-0f96-4da5-a8b9-a9a59bd709b3`。

最终源码复跑已可自动执行的用例：

```sh
env -u ZOTERO_E2E_GOLD_DATA_DIR -u ZOTERO_E2E_GOLD_PROFILE_DIR \
  ZOTERO_SYSTEM_E2E_FAMILIES=PI \
  ZOTERO_TEST_GREP='System E2E runner foundation|System E2E Phase 3 builtin Pi runtime (configures|PI-0[1-5] )' \
  ZOTERO_PLUGIN_ZOTERO_BIN_PATH=<local-linux-zotero-executable> \
  npm run test:zotero:e2e
```

最终 run ID：`f8cd361a-10c7-4ae2-8c2a-fd98de8d4618`。foundation 与 PI-01、PI-02、PI-03、PI-04、PI-05 的 result/cleanup/health 全部 passed，runner 正常退出。包括实际宿主重启、未知效果不重放、审批/用户回答后继续及结果封存。公共设置动作检查也通过。runner 仅将这组所选用例标为 `complete`；未包含 PI-05-safe，不代表完整 Pi 组或 C20 完成。两个 manifest 位于 `artifacts/test-diagnostics/system-e2e/<run-id>/run-manifest.json`。

实际宿主及 `app/application.ini` 均报告 **10.0.5**，本机安装目录仍命名为 10.0.2；不据目录名宣称测试版本，也未改发布矩阵或修复仓库外安装树。工作树验收结果不替代固定候选/宿主版本的发布证据。

### 性能比较

可重复脚本与原始结果位于 `artifacts/pi-audit/benchmark-pi-owner-persistence.ts` 和同目录 `pi-owner-persistence-results.{json,md}`。固定 `b76171955` 的两份持久化模块与工作区快照比较，其余依赖相同。每格 5 个独立进程样本，种子与事后完整性校验不计时。

| 历史条数 | 操作 | 基线中位数 | 优化后中位数 | 基线/优化后索引写入 |
| ---: | --- | ---: | ---: | ---: |
| 1,000 | 单条追加 | 36.212 ms | 25.378 ms | 69,371 / 71 B |
| 1,000 | 单事实批提交 | 42.346 ms | 24.149 ms | 69,371 / 71 B |
| 10,000 | 单条追加 | 165.903 ms | 98.791 ms | 713,121 / 73 B |
| 10,000 | 单事实批提交 | 170.529 ms | 98.616 ms | 713,121 / 73 B |

完整扫描次数从源码路径推导为 2 → 1；索引写量由 inode 是否替换及文件大小推导，未做系统调用计数。种子预热页缓存、单机 Node 24.12.0 和测试 SQLite 都限制结论外推；无绝对性能门禁。

## 剩余评估边界

日志仍在每个写事务内完整校验，SQLite scalar projection 仍由完整历史折叠；本轮没有引入跨事务缓存。索引读取也仍是完整索引读取，正文分页保持有界。超长历史的长期演进应依据测量决定是否引入受验证的 checkpoint，而不是将内存缓存作为事实源。

真实账号 OAuth/额度、Windows 宿主、六宿主兼容矩阵、容量选择和正式 XPI 安装升级仍属于独立发布验收，不能由本轮 Node 测试或单个 Linux 开发宿主代替。

PI-05-safe 自动恢复仍需在隔离宿主显式完成本地端点授权后复验。本轮未运行全仓 Node 测试；覆盖范围为 Pi 及其 Assistant/Workflow/region 集成。未安装依赖、提交代码、归档 change 或完成既有 C20 release change。
