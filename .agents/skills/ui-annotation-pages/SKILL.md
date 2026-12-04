---
name: ui-annotation-pages
description: 从插件 UI 源码生成可在 Open Design 中批注的交互页面，并把批注读回映射到源码位置。用于按用户界面批注修改 UI，或需要刷新已批注页面时。
---

# UI 批注页

## 目标与范围

从仓库根目录执行。把只读 UI Harness 的真实界面导出为独立页面，用户在
Open Design Preview 中用原生 Comment/Mark 批注；批注读回后映射到源码位置，
Agent 据此修改源码，再刷新页面形成闭环。

范围：生成批注页、登记 Open Design 项目、读回批注、刷新页面。不修改生产 UI
代码之外的实现，不使用 Open Design 自带 Agent 或 Send to chat 修改文件，不把
生成页提交进仓库。

## 硬约束

- 生成物只写入 `.scaffold/ui-annotation/`（已 gitignore）。`tests/fixtures/ui-annotation/`
  只放去标识化夹具；`capture --from-local-db` 产生的含本机真实数据的产物不得提交。
- 不启动 Open Design。守护进程未运行时 `import`、`refresh`、`pull` 报错退出，
  由用户启动桌面端后重试；`import-folder` 被拒绝时报错，不退化为复制。
- 批注只经由仓库 Agent 回流。`pull` 只读，不修改批注状态，不删除批注。
- `needs_reanchor` 与 `unresolved` 条目不得凭猜测改源码，先向用户确认。
- 生成失败保留上一版页面与 identities；单界面失败只跳过该页；浏览器不可用属于
  共享前提失效，整批中止且不写任何文件。
- 不覆盖、不回滚工作区中与本任务无关的已有改动。

## 命令

| 步骤 | 命令 |
| --- | --- |
| 录制夹具（仅在宿主流量形状变化或需要更新数据时） | `npm run annotation:ui:capture` |
| 生成批注页 | `npm run annotation:ui:generate` |
| 离线校验 | `npm run annotation:ui:check` |
| 登记 Open Design 项目（首次） | `npm run annotation:ui:import` |
| 登记已有项目或会话 | `npm run annotation:ui:link -- --project <id> [--conversation <id>]` |
| 读回批注 | `npm run annotation:ui:pull` |
| 改源码后刷新 | `npm run annotation:ui:refresh` |
| 查看状态 | `npm run annotation:ui:status` |

通用参数：`-- --surface <id>` 限定单个界面（可重复），`-- --json` 输出机器可读
结果，`-- --root <path>` 更换输出根，`-- --fixture-root <path>` 更换夹具根。

界面清单：`dashboard`、`synthesis`、`assistant-shell`、`assistant-acp-chat`、
`assistant-acp-skills`、`assistant-skillrunner`、`workspace`。每个界面一个页面
`pages/<surface>/index.html`。

## 1. 准备

1. `git status --porcelain=v1` 记录已有改动。
2. `npm run annotation:ui:status` 确认输出根、已生成界面与 Open Design 链接。
3. 夹具缺失时先运行 `capture`。它需要 `.env` 指向的本机 Zotero 数据目录与
   Playwright Chromium；默认去标识化后写入 `tests/fixtures/ui-annotation/`。

## 2. 生成与校验

1. `npm run annotation:ui:generate`。
2. `npm run annotation:ui:check` 必须 `ok`。出现 `page-too-large`、
   `duplicate-identity`、`no-source-locations`、`anchor-missing-source-map` 时先修复。
   `no-source-locations` 只在界面既没有源码位置、也没有声明归属文件时出现。
3. 报告每个界面的 anchors、adopted、minted 与 warning；失败的界面说明错误码。

## 3. 交给用户批注

1. 首次使用 `npm run annotation:ui:import` 把输出目录登记为 Open Design 项目
   （需要 Open Design 已在运行），或用 `link` 登记已有项目。
2. 请用户在 Open Design Preview 中打开 `pages/<surface>/index.html`，使用
   Comment（元素级）或 Mark（区域与文本）批注。
3. 不替用户创建批注，不用 Open Design 的 Agent 改文件。

## 4. 读回批注

1. `npm run annotation:ui:pull`，得到 `.scaffold/ui-annotation/pull/<timestamp>.md`
   与同名 `.json`。
2. 按条目分类处理：
   - `resolved`：按 `file:line:column` 修改源码；`precision` 为 `nearest-ancestor`
     时以祖先位置为准。
   - `resolved` 且带 `source-file-only`：只有归属文件（`sourceFile`），没有行号。
     该界面的可见结构来自静态 HTML 或命令式 DOM；在归属文件内按 anchor 与批注
     正文定位，动手前先向用户确认具体元素。
   - `needs_reanchor`：身份已不在状态里，或只有结构路径。先向用户确认目标元素。
   - `unresolved`：文件级或文本批注，或页面未生成。按批注正文与 `pagePath` 处理，
     必要时请用户补充。
   - 带 `text-drift` 的条目：页面文本已变，批注可能指向旧内容，先确认。

## 5. 修改源码并刷新

1. 只修改清单指向的源码，不改生成物。
2. `npm run annotation:ui:refresh` 重新生成页面，并在已链接项目中重新准备批注
   身份。Open Design 未运行时报错退出，如实报告。
3. `npm run annotation:ui:check` 复验。
4. 请用户在 Preview 中复查；仍有批注时再次 `pull`。

## 失败处理

- `browser-unavailable`：Playwright 或 Chromium 不可用，整批未写入，修复后重跑。
- `fixture-missing`：该界面没有夹具，其余界面照常生成；用
  `npm run annotation:ui:capture -- --surface <id>` 补录。
- `bundle-build-failed`、`host-bundle-failed`：源码打包失败，先修源码。
- `daemon-not-running`：请用户启动 Open Design 桌面端，不代为启动。
- `state-missing`、`od-link-missing`（`pull`）：先 `generate` 或 `import`。

## 参考

- 人工验收清单与降级方案：`references/manual-acceptance.md`。首次接入、Open Design
  行为变化或批注锚定异常时读取。
- 设计说明：`docs/components/ui-annotation-pages.md`。
