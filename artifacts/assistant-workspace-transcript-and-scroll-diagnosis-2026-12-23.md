# Assistant Workspace Transcript 停更与虚拟滚动异常诊断及修复方案

- **日期**：2026-12-23
- **涉及范围**：Assistant Workspace 全部 5 个面板（`pi-skill-runs`、`pi-conversations`、`acp-skills`、`acp-chat`、`skillrunner`）
- **状态**：已完成代码修复。第二、三节描述修复前的情况，行号以 `e9ef10d91` 为基线。复现使用模拟事件和合成数据，Gecko 原生时序仍需实机核验。

---

## 一、问题现象

1. **内置 Agent Skill Run 的 transcript 停更**：运行过程中界面展示的 transcript 在若干条之后停止刷新（但后台 run 仍在继续运行），必须通过切换窗口（切走再切回，且并非每次切标签都生效，往往需要切几次窗口/侧边栏）才能看到后续内容。
2. **虚拟化滚动异常**：滚动条坐标计算存在明显误差，滚动过程中有时会突然弹回贴底状态。
3. **横向排查需求**：确认 Assistant Workspace 内其余面板（Pi Chat、ACP Skills、ACP Chat、SkillRunner）是否存在同类问题。

---

## 二、根因分析与复现证据

### A. Transcript 停更与“切窗口有时生效”

#### A1. `piSkillRun` 丢失除 `text_delta` 外的所有实时 transcript 事件，且适配器把空事件喂给增量通道被静默丢弃

- **事实依据**：
  - `src/modules/piSkillRun.ts`：
    - `recordResult()`（L2065）写入 `tool_result` 后仅调用 `emit(state.requestId, ["transcript"], { sourceEventSeq: ++state.revision })`，未提供 `transcriptEvents`。
    - `onEvent` 的 `assistant_message`（L2403）落盘 `message` 与可选 `thought` 后仅调用 `emit(..., ["transcript"], { sourceEventSeq })`，未提供 `transcriptEvents`。
    - `onEvent` 的 `invocation_terminal` / `terminal`（L2383）落盘 `incomplete-visible` 后同样未提供 `transcriptEvents`。
    - `submitInteraction()`（L2717）写入 `ask_user` 的 `tool_result` 后仅调用 `emit(requestId, [..., "transcript"])`，无 `transcriptEvents` 且无 `sourceEventSeq`。
    - `start()` 中的用户续答消息（L2284）、`prepareInvocation()` 触发的自动 `compaction`、以及失败 `turn_terminal`（L2483）均未触发 `"transcript"` 事件。
  - `src/modules/piSkillRunWorkspaceSurface.ts`（L209–L214）：`mapChange` 无论 `change.transcriptEvents` 是否存在，都构造了非空的 `transcript: { events: change.transcriptEvents || [], ... }`。
  - `src/modules/assistant/publication/assistantWorkspacePublicationRuntime.ts`（L552–L567）：看到 `mapped.transcript` 为真值时只走增量通道（`form: "mutations"`），不再回退为 `readTranscriptPage` 快照。
  - `src/modules/assistant/publication/assistantWorkspacePublicationCoordinator.ts`（L286–L291）：尾页收到空 `mutations`（`!mutations.length && !state.pendingMetadata`）时直接 `return` 丢弃。
- **直接后果**：
  - 增量通道只收到 `text_delta`，缺少切换到完成态并渲染 Markdown 的通知。
  - 工具结果、思考、用户续答和 `ask_user` 结果需等后续快照才能出现。
  - 在 `boundary` 显示模式下，由于缺少 `hard-boundary` 边界事件，已暂存的 `text-continuation` 分片也无法释放。

#### A2. `piSkillRun.readPage()` 丢弃可见条目导致 `items.length !== total - startCursor`（尾页），触发持续 `"gap"` 拒收

- **事实依据**：
  - `src/modules/piTranscriptStore.ts`（L63–L73）：`piTranscriptEntryVisible()` 将 `compaction` 与 `turn_terminal`（`status === "failed"`）标记为 `visible: 1`，`readPiVisibleTranscriptPage()` 将它们计入 `page.totalVisible`。
  - `src/modules/piSkillRun.ts`（L3932–L3989）：`readPage()` 仅投影 `message`、`tool_result`、`thought`，丢弃了 `compaction` 与失败 `turn_terminal`，却把包含它们的 `page.totalVisible` 作为 `total` 返回。
  - `src/sidebar/assistantWorkspaceAcpChild.js`（L550–L554）：`commitMutationBatch()` 强校验：
    ```js
    const expectedLength = Math.min(
      pageMetadata.limit,
      Math.max(0, pageMetadata.totalVisibleItemCount - pageMetadata.startCursor),
    );
    if (order.length !== expectedLength) return null;
    ```
- **复现结果**：向 Pi Skill Run 写入一条 `compaction` 后调用 `readPage()`，返回 `page.items.length = 0`、`page.total = 1`；随后发布一条增量 delta，子页面立即以 `stage: "child-apply", outcome: "rejected", reason: "gap"` 拒收并触发 rebase。
- **直接后果**：长任务运行到一定条数/token 触发自动 compaction 后，页面条数与 `totalVisibleItemCount` 在包含遗漏项的快照中错位，此时增量更新可能因 `"gap"` 被拒收。

#### A3. Pi `readPage()` 缺失内存流式消息，且 4 MiB 字节截断尾页导致 `startCursor` 倒退

- **事实依据**：
  - `src/modules/piSkillRun.ts` 与 `src/modules/piConversation.ts` 的 `readPage()` 只读取磁盘 `transcript.jsonl`，不包含仍在流式输出、尚未落盘的 `assistantId` / `current.itemId`。
  - 流式期间若因任意原因触发 rebase（accumulator 超过 512 条或 256 KiB、compaction 错位、字节截断等），rebase 快照会抹掉当前流式行；随后到达的 `text_delta` 因为内存 `streamingText` / `current.text` 非空，继续发送 `append_text(itemId)`，子页面 `planMutationBatch` 查不到该 `itemId` 再次拒收 `"gap"`，形成持续 `"gap"` → rebase 循环。
  - `src/modules/piSkillRun.ts`（L3969）中 `tool_result` 的 `resultSummary` 未做长度截断（`String(payload.text)` 整段透传），相较 `piConversation.ts` 的 `.slice(0, 12000)` 会增加快照大小。4 MiB 限制按 JSONL 原始字节计算，截断展示字段不会改变它。
  - 当 `readPiVisibleTranscriptPage()`（`src/modules/piTranscriptStore.ts` L626–L633）因 4 MiB `MAX_PAGE_BYTES` 提前截断尾页时（例如 `startCursor = 70, items.length = 30, total = 100, limit = 80`），`AssistantWorkspacePublicationCoordinator.publishTranscriptMutations()`（L261–L263）按 `Math.max(0, totalVisibleItemCount - state.page.limit)` 把 `startCursor` 倒算回 `21`，使子页面 `commitMutationBatch()` 算出 `startAdvance = 21 - 70 < 0` 并持续拒收 `"gap"`。
  - 另外，`src/modules/piConversation.ts`（L1596–L1600）在 `invocation_terminal` / `terminal` 落盘 `incomplete-visible` 时调用 `publishItem()`，对已由 `text_delta` 插入的同一个 `current.itemId` 再次发送 `cardinality: "insert"`，导致 `totalVisibleItemCount` 多加 1，同样触发子页面 `"gap"`；且 `piConversation.ts` 的自动/手动 `compaction` 和失败 `turn_terminal` 落盘后未发 `"transcript"`。

#### A4. `AssistantWorkspacePublicationRuntime.initializations` 永久缓存已 resolve promise，切换 tab 返回不刷新

- **事实依据**：
  - `src/modules/assistant/publication/assistantWorkspacePublicationRuntime.ts`（L636–L643）：`initialize()` 以 `source` 为键将 `{ generation, ownerKey, epoch, promise }` 写入 `this.initializations`，promise resolve 后不会移除，可经 `.catch()`、`deactivate()` 或 `reset(source)` 清理。
  - `src/modules/assistant/workspace/assistantWorkspaceSidebar.ts`（L1451–L1471）：`handleShellAction("set-tab")` 切换 `host.activeTab` 时没有使离开的 tab 在 `publicationRuntime` 中失效。
  - 离开期间该 tab 的 `activity` 为 `"opposite-active"`，`schedule()` 会丢弃其所有 transcript 和非导航 region 更新。
  - 再次切回该 tab 时，`publishAssistantWorkspaceStatePulse(host, "tab-switch", tab)` 调用 `initialize()`，因 `generation`（同一 iframe 文档）和 `ownerKey` 未变，直接返回之前已 resolve 的旧 promise，**不重读 transcript 也不重读 region**。
  - 切换 Library / Reader 目标或关闭重开侧边栏触发 `deactivateTarget()` → `publicationRuntime.deactivate()` 时，`initializations` 会被清空，进而重新读盘刷新。
- **复现结果**：模拟 tab 切走期间写入新消息，切回后调用 `rt.initialize(...)`，直接返回旧 promise，DOM 行数保持不变。

---

### B. 虚拟化滚动条坐标误差与突然滚回贴底

#### B1. 高度估算把单行 `tool-call` 与折叠 `thought` 的隐藏正文算成 `4096px/行`（约 100 倍误差）

- **事实依据**：
  - `src/sidebar/assistantTranscriptRenderer.js`（L491–L515）：`virtualTranscriptEstimatedText(item)` 将 `text`、`summary`、`resultSummary`、`inputSummary`、`title` 全部拼接，再按 80 字符/行、22px/行上限 4096px 估算未测量行高。
  - `tool-call` 实际只渲染单行徽章与截断摘要（~32–40px），`thought` 默认折叠也仅渲染单行标题预览（~32–40px）。
- **复现结果**：
  - 80 条带 15 KB `resultSummary` 的 `tool-call`（plain 模式）被估算为 `totalHeight = 243,512px`（`topSpacerHeight = 242,192px`），而实际总高约 `2,560px`，误差接近 95 倍。
  - 80 条带 15 KB `text` 的默认折叠 `thought`（plain 模式）被估算为 `totalHeight = 267,560px`（`topSpacerHeight = 266,240px`），误差超过 100 倍。
- **直接后果**：滚动条滑块极小、定位完全失真；用户向上拖动滚动条进入未测量区并触发测量后，总高度瞬间塌缩数十万像素，滚动位置被浏览器直接夹紧到文档底部。

#### B2. `setVirtualScrollTop` 在 microtask 清除 `anchor-scroll` 保护，延迟原生 `scroll` 事件误把 `stick` 翻回 `"true"`

- **事实依据**：
  - `src/sidebar/assistantTranscriptRenderer.js`（L825–L853）：`setVirtualScrollTop()` 写完 `container.scrollTop = target` 后，在 `Promise.resolve().then(...)` 微任务中删除 `data-assistant-transcript-anchor-scroll` 并清空 `state.anchorScrollActive`。
  - 模拟延迟派发时，`scrollTop` 赋值产生的 `scroll` 事件到达前，微任务已经清除了保护标志。Gecko 的实际派发时机仍需实测。
  - `installAssistantTranscriptStickiness()`（L1867–L1926）收到该 `scroll` 事件时：`currentScrollTop === previousScrollTop`（不小于 `previousScrollTop`），落入 `isAssistantTranscriptNearBottom(container, threshold)` 判断；只要此时（或因估算塌缩/行折叠导致 `scrollHeight` 缩小后）距底小于 `80px`，就会把 `data-assistant-transcript-stick` 改回 `"true"`，下次渲染即强行贴底。
  - 同样，高频流式期间用户在原生 `scroll` 事件派发前向上滚轮，也可能被紧接而来的 `stickAssistantTranscriptToBottom()` 覆盖。
- **复现结果**：在 `stick = "false"` 下执行一次增量锚点恢复，等待微任务结束后派发延迟的 `scroll` 事件，`data-assistant-transcript-stick` 立即被翻回 `"true"`。

#### B3. `renderMutationEffect` 漏传 `onRequestPage` / `onToggleExpanded`，增量更新后覆盖 `latestOptions`

- **事实依据**：
  - `src/sidebar/assistantWorkspaceAcpChild.js`（L2064–L2096）：`renderMutationEffect()` 调用 `applyAssistantTranscriptEffectsExact()` 时未传入 `onRequestPage`、`onToggleExpanded`、`emptyText`。
  - `src/sidebar/assistantTranscriptRenderer.js`（L3182–L3186）：`applyAssistantTranscriptEffectsExact()` 用本次 `opts` 覆盖 `liveVirtualState.latestOptions`。
- **复现结果**：收到任意一次增量 delta 后，用户滚动到顶部占位区，`pageRequests` 为 `[]`，历史分页加载在下一次完整渲染前失效。thought 的容器委托仍可使用，新增工具组则需要展开回调。

#### B4. 隐藏态高度缓存污染、HiDPI 截断漂移与空态节点残留

- `measureVirtualTranscriptRows()` 在容器不可见（`container.clientHeight <= 0`）时仍调用 `measuredElementHeight(row, estimatedHeight)`，将 `88px` fallback 写入 `rowHeights` 缓存，切回可见后污染真实高度。
- `positiveInteger()`（`Math.floor`）对 Windows HiDPI 浮点行高逐行向下取整，80 行累计产生数十像素的系统性偏差；`.assistant-transcript` 的 CSS `padding-top`（6–8px）也未纳入锚点回退坐标。
- 初始空页（渲染了 `<div class="assistant-transcript-empty">`）收到首次 delta 时，`reconcileVirtualTranscriptChildren()` 只清理带 `data-assistant-virtual-key` 的节点，导致空态占位节点残留 DOM。

---

## 三、各面板在修复前的受影响范围

| 根因 | `pi-skill-runs` | `pi-conversations` | `acp-skills` | `acp-chat` | `skillrunner` |
|---|---|---|---|---|---|
| 实时 `transcriptEvents` 缺失或 `cardinality` 错配 | **严重受影响**（除 `text_delta` 外全丢） | **受影响**（`incomplete-visible` 重复 `insert`、`compaction`/失败 `turn_terminal` 漏发、空数组吞回退） | 无 | 无 | 不适用（纯快照） |
| `readPage` 丢弃可见条目致 `items.length !== total` | **严重受影响**（丢弃 `compaction`、失败 `turn_terminal`） | 无 | 无 | 无 | 无 |
| 流式期 rebase 丢失内存流式行 & 4 MiB 截断 `startCursor` 倒退 | **严重受影响**（且 `resultSummary` 未截断） | **受影响** | 无 | 无 | 无 |
| 切换 tab 返回时 `initializations` 缓存不刷新 | **受影响** | **受影响** | **受影响** | **受影响** | **受影响** |
| 增量渲染覆盖 `latestOptions` 丢失 `onRequestPage` / `onToggleExpanded` | **受影响** | **受影响** | **受影响** | **受影响** | 无（纯快照） |
| 虚拟滚动高度估算 100× 爆炸、延迟 `scroll` 误翻回贴底、隐藏态缓存污染与 HiDPI 漂移 | **严重受影响** | **严重受影响** | **受影响** | **受影响** | **受影响** |

---

## 四、修复方案（审阅修订）

### 验收边界

- 快照与增量共用 Pi 工作区投影。保留规范字段 `status`，避免 streaming、error 在二次规范化时变成 complete。完成消息仅在文本不同的情况下补发正文。compaction 在持久提交处通知，按事实顺序投影。
- 在 owner 串行队列内读取持久页并合入同一时点的活动消息。快照序号落后于已接收事件时重新取页，不能清空更新后提交旧内容。覆盖读取期间 B 到达、此后 C 仍可见的情况。
- live 展示流式尾行，boundary 仅在语义边界出现完整行，silent 保留用户输入、最终回复及失败状态。过滤先于分页与计数。只扩展可重建的索引元数据，保留原始日志。
- 用索引字节预算向前确定相邻页起点。100 条每条约 136 KiB 时应能从 [70,100) 依次访问全部历史。尾页追加不得后退，历史缓存不能跳过中间区间。
- 三个标签切换入口统一处理，复用既有初始化失效机制。相同 owner 和文档重新激活时更新数据并保留阅读位置。新 owner 或文档仍先发 loading。SkillRunner 另有挂载刷新路径。
- 保留浮点测量值到布局求和结束，分开验证程序化恢复、用户滚动和实际 Gecko 布局。补跑 192 组件测试和 241、256、270 的 Pi 持久化与运行测试。


### 1. 统一 Pi transcript 投影，补齐实时事件与流式尾页合并

- **`src/modules/piTranscriptStore.ts`、`src/modules/piWorkspaceTranscript.ts` 与 `src/modules/piOwnerPersistence.ts`**
  - 新增 `projectItem(entry)`，覆盖 `piTranscriptEntryVisible(entry)` 接受的全部条目，包括 `message`（含 `role === "thought"` 兼容）、`thought`、`tool_result`（统一截断 `resultSummary` 到 12,000 字符）、`compaction`、失败 `turn_terminal`。
  - 由 `readPiWorkspacePage()` 读取持久页，在 `readPage` 读取尾页时合并内存中尚未落盘的流式消息（若 `itemId` 尚未出现在已落盘条目中，则追加并同步调整 `total`、`cursor` 与 `previousCursor`，保持 `limit` 不变）。
- **`src/modules/piSkillRun.ts`**
  - `readPage()` 改用共享 `projectItem()`，消除与 `piTranscriptEntryVisible()` 的分叉，并截断 `resultSummary`。
  - 用 `PiTranscriptState.streamingItem` 保存当前消息，供 live 模式读取尾页时合并。准备下一次调用、消息落盘或本轮结束时清除。
  - 补全所有可见写入的 `transcriptEvents`：
    - `recordResult()`：`upsert_item`（`hard-boundary` / `insert`）
    - `assistant_message`：若之前已有 `text_delta` 流式插入，发 `patch_item`（`hard-boundary` / `retain`，更新 `text` 与 `status: "complete"`）；否则发 `upsert_item`（`hard-boundary` / `insert`）；若有 `event.thinking`，同时发 `thought` 的 `upsert_item`
    - `invocation_terminal` / `terminal` 的 `incomplete-visible`：已流式插入则发 `patch_item`（`hard-boundary` / `retain`，更新 `text` 与 `status: "error"`），否则发 `upsert_item`
    - `submitInteraction()` 的 `ask_user` `tool_result`、`start()` 用户续答 `message`、自动 `compaction`、失败 `turn_terminal`：分别发对应 `upsert_item`（`hard-boundary` / `insert`）
- **`src/modules/piConversation.ts`**
  - 复用 `projectItem()` 替换局部 `messageItem()`。
  - 修复 `incomplete-visible` 对已流式 `current.itemId` 误用 `cardinality: "insert"` 的问题，改为 `patch_item`（`retain`）。
  - 为自动/手动 `compaction` 与失败 `turn_terminal` 补发 `transcriptEvents`，并在 `readPage()` 尾页合并内存流式消息。
- **`src/modules/piSkillRunWorkspaceSurface.ts` & `src/modules/piConversationWorkspaceSurface.ts`**
  - `mapChange()` 仅在 `change.transcriptEvents?.length` 非空时填充 `transcript` 字段；若 `kinds` 包含 `"transcript"` 但无增量事件，省略 `transcript` 字段，让 `AssistantWorkspacePublicationRuntime` 回退为 `readTranscriptPage` 快照，避免空数组静默丢弃。

- `assistantWorkspaceActionRouter.ts` 处理两个 Pi 来源的显示模式切换。`assistantWorkspacePublicationHost.ts` 和 Sidebar 在控件或偏好变化时重新读取对应页，跨越 silent 边界时丢弃旧投影缓存。

### 2. 修复发布协调器尾页游标与 tab 切换初始化失效

- **`src/modules/assistant/publication/assistantWorkspacePublicationCoordinator.ts`**
  - `publishTranscriptMutations()` 在尾页且 `projected.visibleItemCountDelta >= 0` 时，将 `startCursor` 改为 `Math.max(state.page.startCursor, totalVisibleItemCount - state.page.limit)`，避免字节截断尾页在追加新条目时 `startCursor` 倒退触发 `startAdvance < 0`。
  - Pi 尾页起点右移时，从刚移出的上一行重新读取索引，避免固定回退 80 条跳过字节受限的历史记录。重读期间有新事件时重新取页。若已有更新的有效页，直接丢弃迟到的旧快照。
- **`src/modules/assistant/publication/assistantWorkspacePublicationRuntime.ts` & `src/modules/assistant/workspace/assistantWorkspaceSidebar.ts`**
  - `leaveTab()` 复用 `invalidateInitializations(source, true)`，离开时递增 epoch 并保留文档和 owner 身份。
  - 在 `handleShellAction("set-tab")`、`openAssistantWorkspaceSidebar()` 与 `toggleAssistantWorkspaceSidebar()` 切离旧 `host.activeTab` 时使旧 tab 的初始化缓存失效，确保切回时重新拉取后台期间的 transcript 与变更 region，同时保留同 tab 并发 `initialize()` 的去重行为。

### 3. 修复虚拟滚动估算、贴底误判与增量回调丢失

- **`src/sidebar/assistantWorkspaceAcpChild.js`**
  - 抽取公共 `transcriptRenderOptions(owner)`，让 `renderTranscriptPage()` 与 `renderMutationEffect()` 共享 `onRequestPage`、`onToggleExpanded`、`emptyText`、`labels`、`mode`、`variant`、`expandedIds`、`renderMarkdown`、`formatTime`。
- **`src/sidebar/assistantTranscriptRenderer.js`**
  - 缓存已有历史页时，尾页右移可能在中间留下缺口。缺口进入视口时，从第一条缺失记录的游标补读，沿用已有的请求去重。
  - **行高估算**：修正 `estimatedVirtualRowHeight(entry, estimatedHeight, options)`：
    - `tool-call`：忽略 `resultSummary` / `inputSummary`，按紧凑行高估算（`Math.min(estimatedHeight, 44)`）。
    - `thought`：未在 `options.expandedIds` 中展开时忽略 `text`，按紧凑行高估算（`Math.min(estimatedHeight, 44)`）；展开时按 `text` 长度估算。
    - `permission` / `status`：按紧凑行高估算（`Math.min(estimatedHeight, 56)`）。
    - `message`：仅按 `text` 长度估算，不再拼接 `resultSummary` / `inputSummary`。
  - **贴底与程序化滚动隔离**：
    - `setVirtualScrollTop()` 不再在 `Promise.resolve().then(...)` 中立即清除 `anchor-scroll` 保护，改为由匹配的目标 `scroll` 事件消费并配合双 RAF 兜底清理。
    - `installAssistantTranscriptStickiness()` 在 `stick === "false"` 时，仅当 `currentScrollTop > previousScrollTop`（明确向下滚动）且 `isAssistantTranscriptNearBottom()` 为真时才恢复 `stick = "true"`，防止因 `scrollHeight` 收缩或同位置 `scroll` 事件误弹回贴底。
    - 增加用户主动向上意图监听（如 `wheel` 事件 `deltaY < 0`），立即取消在途 `stickAssistantTranscriptToBottom` RAF 并置 `stick = "false"`，防止高频流式吞掉用户向上滚动。
  - **测量精度与 DOM 清理**：
    - `measureVirtualTranscriptRows()` 在 `finiteNumber(container.clientHeight, 0) <= 0` 时直接返回 `false`，不写 `88px` fallback 污染缓存。
    - 行高和 spacer 高度保留小数；虚拟锚点回退坐标计入容器 `padding-top`。
    - `applyAssistantTranscriptEffectsUnsafe()` 在挂载新行前清理残留的 `.assistant-transcript-empty` 占位节点。

---

## 五、回归验证

| 测试文件编号 | 覆盖行为 |
|---|---|
| 241 | 按原始字节预算连续读取相邻历史页。 |
| 256、270 | Pi 会话失败时更新原消息、压缩状态发布、Skill Run 失败收尾和交互续答。 |
| 258、260 | Pi 快照与增量、三种显示模式、模式切换动作、迟到的快照和短尾页追加。 |
| 184 | 同文档同 owner 切回时重新读页与区域，丢弃切走前仍在途的读页。新文档仍先显示加载状态。 |
| 97、192 | 增量后上滚加载历史、缓存页间缺口、工具及思考行估高、小数行高、隐藏容器、延迟滚动、向上滚轮、空态清除和区域 DOM 身份。 |

2026-12-23 合并运行上表 8 个测试文件，416 项通过。另行运行的 `npm run test:node:assistant`、根项目与 Sidebar 的 TypeScript 检查、变更代码的 ESLint 和 Prettier 检查、`git diff --check` 均通过。

本次未构建插件或运行 Zotero 实机测试。Node 和模拟 DOM 只能验证事件、分页与布局计算。实机验收时，在长任务持续输出时向上滚动，观察是否能停留在原段落并读到更早的消息。切走标签后等待工具返回，再切回核对新内容和阅读位置。最后在不同显示缩放比例下展开、折叠长思考行，检查滚动条有无跳动。
