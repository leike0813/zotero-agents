# Workflows 组件说明

## 目标

定义 Workflow 包（manifest + hooks）的加载、校验与执行入口，为 UI 与执行内核提供稳定输入。

配套 API 细节请同时参见 `docs/components/workflow-hook-helpers.md`。

## 图片准备与笔记提交

`images.prepareForNoteEmbedding(input, control)` 由 run scope 管理输入校验、读取、摘要和 opaque ref 登记；省略 control 时继承 hook 的取消信号。图片转换由固定脚本的单次 ChromeWorker 使用 `createImageBitmap` 与 `OffscreenCanvas` 完成，与首选项、对话框及主窗口的 document 无关。每次转换独立创建 worker，结束后立即终止。

从读取输入到登记 ref 共用 30 秒预算。调用取消、scope disposal 或插件关闭会结束在途调用并终止其 worker；超时返回 `resource_limited` / `duration_ms`，取消返回 `canceled`。迟到读取或转换结果不允许登记 ref。输入上限 32 MiB、输出上限 8 MiB、scope 累计上限 64 MiB；累计额度在摘要完成后同步检查并登记，避免并发超额。原字节模式仍通过 worker 验证图片，但保留输入字节。

文献代表图在笔记提交前有界准备，默认 JPEG 长边 720px、目标 180 KiB、硬上限 320 KiB、最低质量 0.70。普通失败、不可用和超时记录 skipped 诊断，正文继续提交；取消向上传播并阻止后续提交。笔记事务模块负责正文和嵌入图片的一次原子提交。Markdown/PDF 定位规则由工作流包保留。

## 目录结构

### 单 Workflow 目录（传统格式）

```text
workflows/
  <workflow-id>/
    workflow.json
    hooks/
      preflight.js      # 可选（执行前读侧规划、短路或拆分输入单元）
      buildRequest.js   # 可选（声明式 request 无法覆盖时使用）
      normalizeSettings.js # 可选（workflow 专属设置归一化）
      applyResult.js    # 必需
```

### Workflow Package 目录（多 Workflow 包格式）

v0.3.0 新增，允许一个包内声明多个 workflow 并共享代码：

```text
workflows/
  <package-id>/
    workflow-package.json    # 包索引（必需）
    lib/                     # 共享代码目录
      runtime.mjs
      model.mjs
      ...
    <workflow-id-1>/
      workflow.json
      hooks/
        ...
    <workflow-id-2>/
      workflow.json
      hooks/
        ...
```

**workflow-package.json 格式**：

```json
{
  "id": "literature-workbench-package",
  "version": "1.0.0",
  "i18n": {
    "defaultLocale": "en-US",
    "locales": {
      "zh-CN": "locales/zh-CN.json"
    }
  },
  "workflows": ["literature-analysis", "tag-regulator"]
}
```

### Workflow package 多语言资源

Workflow 是可插拔包，workflow 自身的 label、任务名模板、参数标题/说明由 workflow 包负责本地化，不进入插件内置 `addon.ftl` / `preferences.ftl` 治理。插件只在 UI 边界生成 localized display projection；`workflow.id`、参数 key、request payload、hook runtime 输入和历史任务记录保持稳定。

v1 支持两种声明方式：

- 单个 workflow 可在 `workflow.json` 中声明 `i18n.messages`，key 使用 workflow-local 形式，例如 `label`、`taskNameTemplate`、`parameters.language.title`、`skills.literature-analysis.name`。
- 多 workflow package 可在 `workflow-package.json` 中声明 `i18n.locales`，指向包内 JSON 文件；locale 文件 key 使用 fully-qualified 形式，例如 `workflows.literature-analysis.label`、`workflows.literature-analysis.skills.literature-analysis.name`。

Workflow 负责声明当前 workflow 下的 skill 显示名。Skill 包的 `runner.json.name` 保持为该 skill 的默认名；当 workflow i18n 没有声明 `skills.<skillId>.name` 时，UI 回退显示 `runner.json.name`。

解析回退顺序固定为：精确 locale、语言子标签、`defaultLocale`、raw manifest 字符串、id/key fallback。

### Workflow display 元数据

`workflow.json` 可声明展示专用的 `display` 对象：

```json
{
  "display": {
    "core": true,
    "emoji": "📊"
  }
}
```

- `display.core` 表示核心 workflow。核心 workflow 在 workflow 菜单中排在非核心 workflow 上方，并在 Dashboard 首页显示 Core badge。
- `display.emoji` 是 locale-independent 的显示名前缀，由 manifest 所有，不进入 `i18n.messages` 或 package locale JSON。
- `display` 只影响 UI display projection；`workflow.id`、参数 key、request payload、hook runtime 输入、agent 输出和历史任务记录都不改写。

**包内 hook 可使用相对导入**：

```javascript
// hooks/applyResult.mjs
import { normalizeTag } from "../lib/model.mjs";
import { fetchRemote } from "../lib/remote.mjs";
```

**两种格式并存**：loader 同时支持传统单 workflow 目录和多 workflow 包目录。

## Official / Dev Local / User 目录治理（当前实现）

- Official 目录（订阅安装目标）：
  - `<runtimeRoot>/content/official/workflows`
  - 若 `Zotero.DataDirectory` 不可用，按平台回退到系统标准应用数据目录下的 `zotero-agents/content/official/workflows`
  - 该目录只接收订阅安装产物；插件启动不再从 XPI 内复制 `workflows_builtin`
- Dev Local 目录：
  - 优先使用 `ZOTERO_AGENTS_CONTENT_DEV_ROOT` 下的 `workflows_builtin` 或 `workflows`
  - 未设置环境变量时使用 `<runtimeRoot>/content/dev-local/workflows`
  - debug mode 只控制 `debug_only` workflow 是否可见，不控制是否扫描 dev-local
- 用户目录（`workflowDir`）：
  - 优先使用偏好值 `workflowDir`
  - 为空时默认 `<runtimeRoot>/content/user/workflows`
  - 插件启动时会预创建默认用户 workflow 目录，以及同级默认 user skill 目录
- `.env` 中的 `ZOTERO_PLUGIN_DATA_DIR` 不由插件业务代码直接读取：
  - 该变量由 scaffold 启动器消费
  - 最终体现为运行时的 `Zotero.DataDirectory.dir`

### 订阅安装安全约束

- 订阅安装仅写入 Official 目录，不会写入或清理 Dev Local 与 User 目录。
- official Workflow 包有效安装必须同时满足 install state 文件合法、official
  workflow root 存在，且其中仍能识别 `workflow.json` 或
  `workflow-package.json`。如果 state 文件存在但 official workflow 文件树缺失，
  运行时视为未安装，并暴露 stale install-state 诊断。
- 包内路径必须位于 `content-package.json`、`workflows/` 或 `skills/` 下。
- 安装采用 staging 目录替换目标目录：
  - 先完整写入 staging；
  - 再替换目标目录；
  - 若替换失败，保留/回退到上一次可用 official 内容。

## 官方 Workflow 包订阅与版本维护

官方 Workflow 包独立于插件本体发布。插件默认订阅独立发布仓库：

- GitHub：`https://github.com/leike0813/zotero-agents-workflows`，canonical
  发布源
- Gitee：`https://gitee.com/leike0813/zotero-agents-workflows`，best-effort
  fallback mirror
- Feed 分支：`content-feed`
- 默认入口：`stable/feed.json`

`content-feed` 分支只保存轻量 feed 元数据，不长期提交 zip 包。zip 包发布为
Release assets；feed 中的 `artifact.url` 指向 GitHub release asset，
`artifact.mirrors` 可指向 Gitee release asset。GitHub release asset 与
GitHub feed 发布成功即代表官方 Workflow 包主发布成功；Gitee release asset 与
Gitee feed mirror 是可用性 fallback，发布失败或滞后不应阻断 GitHub 主发布。
回滚通过修改 feed 指向旧 Release asset 完成，只要 sha256、size 与兼容性约束
通过，即使版本号低于当前已安装版本也允许安装。

### 三层版本

- 插件本体版本：`v<x>.<y>.<z>`。`x` 表示插件运行时或内容协议破坏性变化，
  `y` 表示向后兼容能力新增，`z` 表示 bugfix、UI、安装器或订阅逻辑修复。
- 官方 Workflow 包版本：独立 semver。仅 Workflow 包升级时只 bump 内容包版本，
  不 bump 插件版本。
- 内容运行时协议版本：`content_api`。当前插件支持版本为 `3.0.0`。Workflow
  包需要新运行时能力时，优先通过 `requires.content_api` 表达。

### Feed 与兼容性字段

每个 feed package 至少声明：

```json
{
  "id": "zotero-agents-official-workflows",
  "version": "0.1.0",
  "channel": "stable",
  "debug_content": false,
  "content_api": "3.0.0",
  "requires": {
    "plugin": ">=0.4.0 <0.5.0",
    "content_api": "^3.0.0",
    "zotero": ">=7 <11"
  },
  "artifact": {
    "url": "https://github.com/leike0813/zotero-agents-workflows/releases/download/official-workflows-v0.1.0/zotero-agents-official-workflows-0.1.0-stable.zip",
    "mirrors": [
      "https://gitee.com/leike0813/zotero-agents-workflows/releases/download/official-workflows-v0.1.0/zotero-agents-official-workflows-0.1.0-stable.zip"
    ],
    "sha256": "sha256:...",
    "size": 12345
  }
}
```

安装器在下载前检查 `requires.plugin`、`requires.content_api` 与
`requires.zotero`。不兼容的包不会安装；启动自动检查和偏好页会展示原因。
`artifact.path` 仅作为 dry-run、本地测试或旧 feed 的相对路径兼容入口。
有显式 `artifact.url` 或 `artifact.mirrors` 时，只逐个尝试这些地址并去重；
仅有相对路径时，才按配置的 feed 根地址解析候选包地址。

Feed 读取（含正文）总时限为 15 秒。每个 ZIP 候选地址的响应头时限为 15 秒，
正文无新数据时限为 30 秒，总时限为 120 秒；超时中止请求并转向下一地址。
下载阶段显示已接收/总 MB 和当前尝试次数，每 200 ms 至多更新一次，开始和
结束立即更新。下载完成仍须校验 digest、size、manifest，再暂存和安装。
全部地址失败时，返回每个地址的 timeout、HTTP、network 或 integrity 诊断，
保留已安装内容；偏好页保留失败提示并恢复检查及重试按钮。

### Channel 规则

- `stable`：默认用户源，排除 `debug_only`。
- `beta`：可选预览源，排除 `debug_only`。
- `dev`：开发者源，可包含 `debug_only`，安装仍要求 debug mode。

Prefs 的“官方 Workflow 包”区提供 channel 切换入口。普通模式只显示
`stable` 与 `beta`；`dev` 只在 debug mode 下显示/可选。若隐藏偏好中残留
`dev`，但当前未启用 debug mode，运行时有效 channel 回退为 `stable`，避免普通
用户启动检查或安装 dev feed。

客户端不提供任意 URL、revision 或本地历史版本回滚入口。回滚由发布端管理：
维护者将目标 channel 的 feed 指向旧 release asset 后，插件会把该 feed
识别为 rollback/replacement，只要 digest、size 与兼容性约束通过，即可安装。

插件运行时优先使用 GitHub primary feed。只有 primary feed 不可用时才使用
Gitee mirror；有效 primary feed 返回后不读取 mirror，镜像下载仍按所选 feed 的
digest 和 size 校验。发布 gate 默认
只强校验 GitHub feed 与 GitHub release asset；Gitee mirror 校验是显式维护操作。

### 正式发布频道选择

`content-package.version.json` 的 `version` 由 stable/beta 共用，dev 单独使用
`dev_version`（`X.Y.Z-dev.N`）。开发调试用
`npm run release:content-package -- patch --channel dev` 递增 N，不改变正式版本。
正式版本仍用 `patch|minor|major|version`；调整 dev 基础版本时显式给出新的
`X.Y.Z-dev.N`。ZIP manifest、feed、文件名和 release tag 都使用所选频道版本。

正式发布必须显式指定频道，不存在隐式全频道默认值：

```shell
npm run release:content-package -- --dispatch --watch --channels stable,beta --ref main
npm run release:content-package -- --dispatch --watch --channels dev --ref dev
```

发布线与频道严格隔离：`main` 只接受 `stable`、`beta` 或二者组合，`dev` 只接受
`dev`。其他 ref 与跨发布线组合会在构建和发布前被拒绝。单频道与分批发布只构建、
上传、更新和验证所选频道；发布端只替换 `content-feed/<channel>/feed.json`，不会清空
分支、删除未选频道的 feed 或触发 Gitee 同步。

构建预检在生成物同步后运行
`npm run check:content-package-release -- --current-branch`：main 核对 stable/beta，
所有 dev 开头的分支核对 dev。检查按各频道已发布的 revision/时间重建当前内容，
校验 GitHub feed、ZIP 与 checksum；内容过期或证据不足时停止 build。
其他分支和 detached HEAD 需要明确 `--channels` 范围。此检查不授予发布权限，
实机测试前还须在目标 Zotero 安装对应频道的当前内容包。

Host Bridge 七个保留 Skill 随插件 XPI 发布，不属于 Content Package。内容包构建
只扫描剩余的 `skills_builtin/` 与 `workflows_builtin/`；Host Bridge complete
receipt 是插件发布门禁，不阻塞独立的内容包发布。

## Manifest（当前实现）

Manifest 契约由以下 schema 唯一定义（SSOT）：

- `src/schemas/workflow.schema.json`
- 该文件同时用于”作者编写参考”和”loader 运行时结构校验”

### hooks.preflight

`hooks.preflight` 是执行阶段的可选规划钩子，运行位置在 v2 planner 生成
不可变顶层执行单元之后、`buildRequest` 或声明式 request 编译之前。

职责边界：

- 只做当前顶层单元内的读侧判断、request 展开或短路 apply 输入生成。
- 不直接写 Zotero；所有写入仍必须走 `applyResult + handlers`。
- 不生成 provider request；provider request 的唯一事实源仍是 `buildRequest` 或声明式 `request`。
- 不参与菜单启用、debug 分类或 Host Bridge readiness。可见性仍由 manifest selection policy 和 validation metadata 决定。
- 不修改 `selectionContext`；preflight 产出的执行计划通过 `preflight` 参数传给 `buildRequest`，并通过 `resultContext.preflight` 传给 `applyResult`。

支持的 outcome：

```ts
type PreflightOutcome =
  | { kind: "continue"; context?: Record<string, unknown> }
  | {
      kind: "replace-units";
      units: PreflightUnit[];
      aggregate?: PreflightAggregatePlan;
      context?: Record<string, unknown>;
    }
  | {
      kind: "short-circuit-apply";
      apply: PreflightApplyInput;
      context?: Record<string, unknown>;
    }
  | { kind: "skip"; reason?: string };
```

`replace-units` 可把一个顶层单元展开成多个 request；这些 request 仍共同占用
一个 Host 并发槽，并分别走普通 `buildRequest`。当同时声明 aggregate v1：

```json
{
  "id": "source-item-or-file",
  "mode": "single-apply",
  "applyWhen": "all-succeeded",
  "orderBy": "unit.order"
}
```

runtime 会等待所有 child request 成功后，只调用一次原 workflow 的
`applyResult`。`resultContext.aggregate.children` 按 `unit.order` 排序，包含每个
child 的 request、runResult、resultContext、bundleReader 和 preflight context。

典型用法：

- metadata curator：preflight 默认先用 Zotero 本地 API 查询确定标识符；命中高价值 metadata 时返回 `short-circuit-apply`，未命中或显式启用 `skip_identifier_fast_path` 时 `continue` 到轻量 SkillRunner 搜索。
- MinerU 长 PDF：preflight 根据页数与 outline 生成多个带 `page_ranges` 的 replacement units，并用 aggregate single-apply 合并多个结果包。

### workflow-package.json（Workflow Package 索引）

包索引契约由以下 schema 定义：

- `src/schemas/workflow-package.schema.json`

字段：

- `id`（必需）：包标识符
- `version`（必需）：版本号
- `workflows`（必需）：包内 workflow manifest 相对路径数组，例如 `literature-analysis/workflow.json`

### workflow.json（Workflow 声明）

最小合法示例：

```json
{
  "schemaVersion": 2,
  "id": "minimal-pass-through",
  "label": "Minimal Pass Through",
  "provider": "pass-through",
  "trigger": { "requiresSelection": true },
  "inputs": {
    "member": { "kind": "parent" },
    "grouping": { "mode": "each" }
  },
  "validateSelection": {
    "select": { "policy": "input-member", "source": "selected" },
    "filters": []
  },
  "hooks": {
    "applyResult": "hooks/applyResult.js"
  }
}
```

包含常见可选字段的示例：

```json
{
  "schemaVersion": 2,
  "id": "declarative-skillrunner",
  "label": "Declarative SkillRunner",
  "provider": "skillrunner",
  "trigger": { "requiresSelection": true },
  "parameters": {
    "language": {
      "type": "string",
      "enum": ["zh-CN", "en-US"],
      "allowCustom": true,
      "default": "zh-CN"
    }
  },
  "inputs": {
    "member": {
      "kind": "attachment",
      "accepts": { "mime": ["text/markdown"] }
    },
    "grouping": { "mode": "each" }
  },
  "validateSelection": {
    "require": {
      "selection": {
        "counts": { "attachments": { "min": 1 } },
        "allowMixed": false
      }
    },
    "select": { "policy": "input-member", "source": "selected" },
    "filters": [{ "kind": "source-file-exists", "phase": "availability" }]
  },
  "execution": {
    "mode": "auto",
    "skillrunner_mode": "auto",
    "poll_interval_ms": 2000,
    "timeout_ms": 1200000,
    "feedback": {
      "showNotifications": true
    }
  },
  "result": {
    "fetch": {
      "type": "bundle"
    }
  },
  "request": {
    "kind": "skillrunner.job.v1",
    "create": {
      "skill_id": "literature-analysis"
    },
    "input": {
      "upload": {
        "files": [{ "key": "source_path", "from": "selected.source" }]
      }
    }
  },
  "hooks": {
    "applyResult": "hooks/applyResult.js"
  }
}
```

说明：

- `hooks.applyResult` 必需。
- `hooks.normalizeSettings` 可选（用于 workflow 设置归一化，phase: `persisted` / `execution`）。
- buildRequest 能力必需，但实现方式二选一：
  - `hooks.buildRequest`
  - `request`（声明式）
- 例外：当 `provider = "pass-through"` 时，允许省略 `request`，runtime 会补全请求；v2 的 trigger、inputs 与 validateSelection 仍须显式声明。
- 两者同时存在时，优先 `hooks.buildRequest`。
- `provider` 必须显式声明，是 workflow 可用 backend 类型的唯一推断来源；`request.kind` 只描述请求协议/形状，不参与 backend 兼容性推断。
- `execution.feedback.showNotifications`（可选，默认 `true`）语义：
  - `false`：禁用 workflow 执行提醒 Toast（开始、单任务、结束汇总、跳过/失败提示）；
  - `true` 或缺省：显示非阻塞 sticky Toast，用户点击后关闭；同时最多显示 3 个 workflow 执行提醒 Toast。
- `execution.skillrunner_mode`（`auto|interactive`）语义：
  - 对 SkillRunner job 请求形状生效（`request.kind=skillrunner.job.v1`）；
  - 使用 `skillrunner.job.v1` 的 workflow 必填；
  - 当前会在执行链注入到请求的 `runtime_options.execution_mode`；
  - 不替代旧字段 `execution.mode`，两者语义并存。
- `parameters.<key>.allowCustom`（仅 `type=string` 生效）语义：
  - `true`：`enum` 作为推荐选项，settings UI 提供”推荐下拉 + 可编辑输入”，运行时允许非枚举字符串值；
  - `false` 或缺省：`enum` 作为硬约束，非枚举值会在归一化时回退默认值或被丢弃。
- `debug_only`（可选，布尔）语义：
  - `true`：workflow 仅在调试模式下可见（右键菜单不显示）；
  - `false` 或缺省：正常显示。

### Agent-facing 内建 Workflow Catalog

Generic Zotero research surface 在
`addon/content/host-bridge-skills/zotero-library-agent/references/workflow-catalog.md`
中发布内建 workflow
目录，帮助 agent 在执行实时发现之前缩小候选范围。目录不是独立维护的
workflow 清单：`scripts/host-bridge/host-bridge-workflow-catalog.ts` 从
`workflows_builtin/manifest.json`、各 package manifest 及其 `workflow.json`
读取正式发布闭包，并排除 `debug_only: true` 的 workflow。

目录与运行时 `workflow list` / `workflow describe` 共同使用
`src/workflows/manifestContract.ts` 的纯投影，统一导出 provider
兼容性、execution modes、selection、必填参数和结果证据。新增或修改这些
manifest 字段时，不得在 renderer 或 Host Bridge 控制器中复制一套映射；
应修改共享投影，并同时验证运行时描述与生成目录。

生成目录只陈述 manifest 的静态选择事实。实际可用性、当前输入、provider
profile、校验结果和提交条件始终以实时的 `workflow list`、`workflow
describe`、`workflow validate-input`、`workflow profile describe` 与
`workflow profile validate` 为准。

## 已废弃字段（会被视为非法 manifest）

下列字段已弃用，出现即视为无效 workflow：

- 顶层 `backend`
- 顶层 `defaults`
- `request.result`
- `request.create.engine`
- `request.create.model`
- `request.create.parameter`
- `request.create.runtime_options`
- `execution.supportedBackends`

## 声明式 request（当前支持）

由 `src/workflows/declarativeRequestCompiler.ts` 编译：

- `skillrunner.job.v1`
- `skillrunner.sequence.v1`
- `generic-http.request.v1`
- `generic-http.steps.v1`
- `pass-through.run.v1`

### pass-through.run.v1 关键约束

- `kind` 固定为 `pass-through.run.v1`
- 请求由 runtime/compiler 自动补全，包含：
  - 完整 `selectionContext`
  - `parameter`（workflow 参数）
  - `targetParentRef/taskName/sourceAttachmentRefs`；上传所需本地路径只在准备阶段从 canonical attachment file descriptor 解析
- pass-through 不再隐式推断或拆分输入单元；它与其他 provider 共同消费 v2 planner 产出的顶层执行单元。
- `inputs.grouping.mode` 决定顶层单元：`each` 逐候选、`all` 聚合全部候选、`parent` 按稳定 parent identity 分组。

### skillrunner.job.v1 关键约束

- `request.create.skill_id` 必填
- `request.create.skill_id` 指向的 skill 必须存在于有效 plugin skill registry，
  且该 skill 本身通过 registry 校验
- `request.input.upload.files` 可选（仅 file-input workflow 需要）
- `files[].from` 当前支持：
  - `selected.markdown`
  - `selected.pdf`
  - `selected.source`（由当前输入单元筛选后的唯一源附件，支持 markdown/pdf）
- 每个 selector 在当前输入单元必须唯一命中，否则该输入单元报错/跳过
- 声明式编译会自动把 `files[].key` 写入 create body 的 `input.<key>`，值为 `uploads/` 根下相对路径（例如 `inputs/source_path/example.md`）；该 upload-relative 路径由单一 provider mapping 模块 `src/providers/skillrunner/uploadMapping.ts` 生成，声明式编译与 sequence runtime 共用同一投影
- `upload_files` 仅用于“本地文件路径 -> zip entry”映射；zip entry 与 `input.<key>` 路径必须一致

### skillrunner.sequence.v1 关键约束

文献分析、深度阅读以及创建和更新主题综合均可在工作流设置中选择内建 Agent。
Pi 使用 Agent 设置中的 Skill Run 默认模型，未设置时继承通用默认。各步独立提交结果，
`reuse-workflow` 沿用同一次执行的工作区。等待回答或权限审批时，在 Assistant Workspace
继续当前步骤。已完成的步骤保留产物和写回回执。

- `request.sequence.steps[]` 至少包含 1 个 step
- 每个 step 必须声明 `id`、`skill_id`、`mode`
- 每个 step 的 `skill_id` 必须存在于有效 plugin skill registry，且对应 skill
  本身通过 registry 校验
- `result.final_step_id` 必须指向其中一个 step

## 输入规划协议

`inputs` 与 `validateSelection` 是两个不能互换的契约：

- `inputs` 是消费方契约。`member.kind` 唯一声明 request/preflight 接收的原子成员类型；`member.accepts.mime` 仅约束 attachment 成员；`grouping.mode` 决定成员如何组成顶层执行单元。
- `validateSelection` 是生产方契约。`require.selection` 对原始选择校验一次，`select` 产生有序候选，`filters` 按顺序过滤候选，`require.candidates` 再校验过滤后的候选数量。
- `trigger.requiresSelection` 只控制空选择是否允许进入规划，不替代 selection requirements。
- `preflight` 在 grouping 之后运行，可以为当前顶层单元 replace/expand request，但不能改变顶层单元或 Host 并发槽。

confirmed planning 是执行正确性的唯一事实源；menu/preview 只应用 availability-safe 规则。即使未声明 candidate count，零候选也会以“无合法输入”结束。

触发菜单仅将已识别的禁用原因映射为本地化文案。缺失或未识别的原因显示“未知错误”；读取选择或检查输入失败时显示“无法检查工作流输入”。异常细节记录在运行日志中。

文献源选择只在宿主标记为可读取的 Markdown 和 PDF 中应用原有优先顺序。
受管笔记读取报告旧版、损坏或缺失 payload 时，规划继续检查其余笔记。这些
旧件不参与导出、摘要配图和已有工件就绪判定。工件详情仍提供类型化诊断。

`generated-note-readiness` 的 payload requirements 按 JSON Pointer 读取字段；
`const`、`enum`、`type`、数值范围与数组长度同时声明时必须全部满足。
`enum` 只接受 JSON primitive 候选。Literature Analysis 的评分 readiness
接受 v1/v2 两种 schema，仍要求六维及合法聚合分；未知版本不能作为已有评分。

## 运行时兼容

- loader 同时支持 Zotero 与 Node。
- 禁止在 loader 顶层静态引入 Node 内置模块（避免 Zotero 打包失败）。
- `provider = "pass-through"` 时，执行上下文使用本地虚拟 backend（无需配置 backend profile）。
- Provider/backend 兼容性由 `provider` 派生：
  - `provider = "acp"`：只能由 ACP backend 执行；
  - `provider = "skillrunner"`：当前可由 SkillRunner backend 或 ACP backend 执行；
  - 其他 provider：只匹配同名 backend type；
  - `request.kind` 不参与兼容性推断。
- Hook 加载策略：
  - Node：动态 import，失败回退到文本导出转换
  - Zotero：脚本加载器，失败回退到文本导出转换

### Hook 执行模式

- `precompiled-host-hook`：bundled hook，在宿主环境预编译后执行（v0.3.0 新增，支持包内相对导入）
- `legacy-text-loader`：传统文本转换加载
- `node-native-module`：Node 原生 ES 模块

### Runtime Context 字段（Hook 可访问）

Hook 接收的 `runtime` 对象包含：

- `handlers`：通用操作处理器
- `helpers`：Hook 辅助函数（见 `docs/components/workflow-hook-helpers.md`）
- `hostApi`：宿主 API（文件操作、通知等）
- `hostApiVersion`：API 版本号
- `zotero`：Zotero 全局对象
- `debugMode`：是否处于调试模式
- `workflowId`：当前 workflow ID
- `packageId`：所属包 ID（仅 workflow package）
- `workflowRootDir`：workflow 根目录绝对路径
- `packageRootDir`：包根目录绝对路径（仅 workflow package）
- `workflowSourceKind`：`"official" | "dev-local" | "user" | ""`
- `hookName`：当前执行的 hook 名称
- `fetch` / `Buffer` / `btoa` / `atob` / `TextEncoder` / `TextDecoder` / `FileReader` / `navigator`：浏览器/Node 兼容的全局能力

## Workflow 设置入口（当前实现）

- Workflow 设置改为“每个 workflow 独立设置页”，设置页内不再提供 workflow 下拉切换。
- 右键菜单中的 `Workflow Settings...` 为二级菜单，按 workflow 列出独立设置入口。
- 首选项页的 `Workflow Settings` 按钮会先弹出 workflow 列表，再进入对应 workflow 设置页。
- `Run Once` 默认值语义：
  - 每次打开某个 workflow 设置页时，Run Once 的 profile / workflow 参数 / provider 选项默认值都会从当前 Persistent 设置初始化；
  - 不提供单独的“是否跟随 Persistent”开关；
  - 重新打开设置页会重置待消费的一次性覆盖显示值，避免展示过期 Run Once 输入。
- `normalizeSettings` 钩子语义：
  - `phase = persisted`：用于持久化写入前的配置归一化；
  - `phase = execution`：用于执行前 workflow 参数归一化；
  - hook 返回 `undefined` 时，保持内核默认归一化结果。

### normalizeSettings 设计意图与适用场景

- 该钩子用于承载“workflow 专属配置语义”，避免把业务规则写进插件核心。
- 它不是某个 workflow 的专用能力；具体业务校验应由对应 workflow 自己提供。
- 适用场景（典型）：
  - 条件依赖：例如 `data_source=bbt-json` 时强制补默认端口；
  - 跨字段联动：A/B 互斥、C 由 D 推导；
  - 配置迁移：旧字段到新字段的兼容迁移；
  - 执行前稳态：清理非法值，确保本次运行参数可执行。
- 若 workflow 没有此类专属语义，可不提供该钩子。

## 失败语义

- 当候选经 member compatibility 与声明式 filters 处理后为空：workflow 跳过并返回 `no valid input units`。
- 当最小声明 workflow 既无 `request` 又非 `pass-through`：loader 视为无效并跳过。
- 当 provider/请求种类不匹配：执行期失败并进入任务失败汇总。

## applyResult 约束

- `applyResult` 通过 `bundleReader` 与 `runResult` 获取执行输出。
- 当 provider 返回 bundle 时，`bundleReader` 可提供：
  - `readText(entryPath)`
  - `getExtractedDir()`（用于目录级结果物化）
- 当 provider 仅返回 `resultJson`（无 bundle）时，`bundleReader.readText()` 会抛错，hook 应按 `runResult` 分支处理。

## Workflow Editor Host（新增）

- 核心新增通用 `workflowEditorHost`：
  - 统一管理编辑窗体生命周期（打开、保存、取消、销毁）；
  - 提供 renderer 分发（按 `rendererId`）与显式错误上报；
  - 对多输入触发场景按队列串行打开窗体（一次仅一个窗体）。
- 关闭语义（当前实现）：
  - 未修改直接关闭：直接关闭，不弹二次确认；
  - 已修改后关闭：弹出“是否保存修改”确认；
  - 选择保存：按 Save 路径序列化并返回；
  - 选择不保存：按未保存关闭返回。
- workflow 侧负责 renderer（业务 UI 与字段绑定），核心不再承载 workflow 专用编辑界面实现。
- 归档说明：旧的 `reference-note-editor` workflow 已从 active built-ins 移除；通用 editor host 仍可供其他 active workflow 使用。

## deprecated reference note workflows

`reference-matching` 和 `reference-note-editor` 已从 official workflow package 中移除，历史实现归档在 `deprecated/workflows_builtin/literature-workbench-package/`。

- active workflow registry 不再加载或展示这两个 workflow；
- stale workflow settings 不做迁移保真，除非用户自行安装同名 custom workflow，否则会被忽略；
- note-level citekey 回填不再是 active workflow 能力，引用整理由 Synthesis sidecar / Advanced Reference Matching 负责；
- references note 的 machine payload 仍可保留 `citekey` 字段，但可见 HTML 表格不再显示 Citekey 列。

### Reference 表格列映射（共享规则）

- active references-note writers 使用同一套 canonical `references-table` 渲染规则，列顺序为：
  - `#`、`Year`、`Title`、`Authors`、`Source`、`Locator`。
- `citekey` 可以保留在 `references-json` payload 中供 machine reader 使用，但不得作为可见表格列渲染。
- `Source` 列取值优先级（命中首个非空即停止）：
  - `publicationTitle` > `conferenceName` > `university` > `archiveID`。
- `Locator` 列由以下字段按固定顺序合并：
  - `volume`、`issue`、`pages`、`place`；
  - 渲染格式为：`Vol. <volume>; No. <issue>; pp. <pages>; <place>`（空字段跳过，不补占位）。

## mineru workflow（新增）

路径：`workflows/mineru/`

### 输入约束

- `inputs.member.kind` 为 attachment，MIME 仅接受 PDF，`grouping.mode` 为 `each`；每个 PDF 形成一个顶层执行单元。
- 直接选 PDF：一附件一任务。
- 选父条目：自动展开其子 PDF 附件并一附件一任务。
- 仅当目标目录存在同名 `<pdfBaseName>.md` 时，候选在 execute-phase `artifact-absent` filter 中被跳过。
- 若本次触发所有候选 PDF 都命中该冲突，则 workflow 不提交任何 job，执行汇总中 `skipped` 等于候选输入总数。
- 若仅部分候选命中冲突，则仅提交未冲突 PDF，执行汇总中 `skipped` 为被剔除数量。
- 若仅存在 `Images_<itemKey>` 目录而无同名 `.md`，不跳过。

### 请求链路

- provider 使用 `generic-http`，request kind 为 `generic-http.steps.v1`。
- 调用链路：
  - `POST /api/v4/file-urls/batch` 申请上传 URL
  - `PUT upload_url` 上传 PDF
  - `GET /api/v4/extract-results/batch/{batch_id}` 轮询状态
  - `GET full_zip_url` 下载 bundle bytes
- Token 不在 workflow 参数中维护，统一来自 backend profile 的 `auth.kind=bearer`。

### 结果物化

- 从 bundle 中读取 `full.md`，重命名为 `<pdfBaseName>.md` 并写回到 PDF 同目录。
- `images/` 重命名为 `Images_<itemKey>/` 并移动到 PDF 同目录。
- markdown 内 `images/...` 引用会改写为 `Images_<itemKey>/...`。
- 若目标目录已有同名 `Images_<itemKey>`，先删除旧目录，再落新目录。
- 物化成功后，把 `<pdfBaseName>.md` 以链接附件形式添加到 PDF 父条目下。
- 若父条目下已存在同路径 `<pdfBaseName>.md` 附件链接，`applyResult` 不会重复创建附件。
- bundle 缺少 `full.md` 时，当前任务直接失败，不做部分回写。

## 测试点（TDD）

- manifest 字段校验与废弃字段拒绝
- hooks 路径与导出函数校验
- `buildStrategy = hook | declarative` 分支行为
- 声明式 request 编译与输入映射约束
- Node/Zotero 双运行时 loader 行为

## 文档维护检查清单

- 修改 `src/workflows/types.ts` 中 `WorkflowHooksSpec` 或 `WorkflowManifest` 后，同步更新本文件的 manifest 契约章节。
- 修改 `src/workflows/loader.ts` 的 hook 载入策略或失败语义后，同步更新本文件的运行时兼容/失败语义章节。
- 修改 Managed Note owner 的 References 表格渲染逻辑后，同步更新本文件的“Reference 表格列映射”。

## Host API（Hook 可调用）

`runtime.hostApi` 是精确的 Workflow Host API v12 投影。其身份由
`src/workflows/workflowHostContract.ts` 的只读 manifest 唯一持有：24 个顶层
key、22 个模块、97 个 callable。Hook 只通过以下命名模块访问宿主能力：

- `addon`、`environment`、`context`
- `library`、`metadata`、`mutations`、`notes`、`images`、`attachments`
- `managedNotes`、`literatureArtifacts`
- `bibliography`、`researchBundles`、`statusTags`
- `file`、`archive`、`resources`、`clipboard`
- `editor`、`notifications`、`logging`
- `synthesis.searchEvidence`、`synthesis.workflowApply`、`synthesis.topics`、
  `synthesis.artifacts`、`synthesis.tags`

交互与非交互投影具有相同结构；非交互调用 UI 成员时返回稳定的
`interaction_required`。Hook scope 不提供 `runtime.zotero`、
`runtime.handlers`、`runtime.helpers`、`IOUtils`、`Components` 或 addon 对象。
文件系统 adapter 由 `src/modules/runtimePersistence.ts` 在每次调用时晚绑定；
包内纯逻辑应放在 package-local module 中并通过相对路径导入。

`library.listSavedSearches` 返回 portable ref 和显示名称。集合、笔记、附件、
批注和 payload 使用 Broker 源头分页，默认 25、最大 100；完整任务必须沿
`hasMore` / `nextCursor` 消费所有页。payload 页的 `total` 为 `null`，空页仍可能
有后续候选，不得按数组长度停止。单页目标读取失败使整页失败。Hook 的运行级
取消信号由 Host projection 传入 Broker，并在后续页进入 Host 前检查。

`library.searchItems(input, control?)` 是 Broker 词法检索的显式 Workflow
投影。请求复用 C2 的 `SynthesisSearchRequest` 与
`SynthesisLibrarySearchScope`，并允许 `sourceKinds`；结果为
`SynthesisSearchResult<LibraryItemSearchHit>`。每个 hit 只包含常规条目摘要和
`matches`，其中逐项提供 evidence source、opaque source version、location、
matched terms 与 phrase-match fact。共享结果保留 status、method、coverage、
issues、cursor、hasMore 和 total；不公开 score 或本地路径。`control` 原样进入
Broker。原生检索未就绪时，结果信封返回 `status: "unavailable"`、
`source_unavailable` issue 和 `total: null`；Hook 必须读取 status，与
`completed` 的零命中结果区分。`host.synthesis` 仍只暴露自身 manifest
声明的成员。

`synthesis.topics.search(input, control?)` 是 `SynthesisClient.topics.search`
的显式投影，使用共享 `SynthesisTopicSearchRequest`：`query` 必填非空，可选
`sections` 限定规范 section 名，`limit` 默认 25、最大 100，`maxResults` 默认
100、最大 500，`cursor` 是不透明续页凭据。返回
`SynthesisSearchResult<TopicSearchResult>`：每个 Topic 一条 result，含
`topicId`、`matchedSections` 和 `matchReasons`（`query_terms` / `exact_phrase`），
不返回公开 score、block ID 或本地路径。`coverage` 使用 `kind: "topic"` 的
逐 section 状态，`issues` 沿用共享闭合集合且 `sourceKind` 为 `null`。
`method` 恒为 `lexical`；只有完整扫描才给出精确 `total`，否则为 `null` 且
`status` 为 `limited`。`nextCursor` 只描述同一冻结轮次内的后续页，Hook 必须
读取 `hasMore` 继续，并接受 stale / expired cursor 的类型化错误。

`synthesis.topics.getContext(input, delivery?, control?)` 是
`SynthesisClient.topics.getContext` 的显式投影：请求与可选 `delivery` 原样转发给
既有 owner，DTO 与错误行为不变。它不做检索、不做 resolver 展开，也不额外解析
paper scope。命中某个 Topic 后按 `view` 读取结构化上下文时用它，不要另建读模型。
`delivery` 省略时与显式传 `undefined` 等价。三者与 `synthesis.topics.getReport`
同组，均由同一个 synthesis owner 提供。

`synthesis.workflowApply` 接收 v12 闭合 DTO。Topic Plan 的结构以
`packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1` 为准，
planner 输出 Schema 由 `build:canonical-literature-validators` 同源生成。
resolver 使用 `tag.and/or/not` 和 `combine`；Python planner 检查覆盖分母、
CAS 和成员关系，最终输出结构由 ACP/SkillRunner 的输出 Schema 校验。

主题 create/update 的工作流包负责读取产物、重写嵌套 manifest 路径并提交
`{ bundle, assets }`。转换上限为 256 个资产、单个 5 MiB、合计 50 MiB。
Host 方法的第二参数只表示 `WorkflowCallControl`。文献分析和笔记导入共用
包内 digest 转换，从 `RegularItemDetailDto` 投影扁平条目快照，并省略缺失的
可选 artifact/source 字段。Synthesis 失败保留已成功写入的笔记；重试资格
取自 Host 错误契约，结构错误是不可重试的 `invalid_request`。

跨语言覆盖由 `check:synthesis-cross-language-contracts` 分别报告入口样本、
递归结构、真实执行和工作流生产者证据；映射完整不代表执行覆盖完整。
缺失、跳过或仅 mock 的项目保留在 `uncovered` 中，不能计入 100%。
native 观察样本按源码与 executable 身份隔离，单条最多 512 KiB。
观察模式只归因实际运输值：祖先 union/条件分支须成立，探针不得改动原值；
合成的上下界和非法输入仍须通过真实 native 回放验证。报告中的
`structureExecution.nativeObservations` 列出样本、已归因义务及执行预算。
检索 corpus 覆盖已启用的 embedding identity、含待发布 identity/scope 的暂停状态、
非空 issue 列表，以及 256 个唯一 paper refs 的有效上界；空列表不能提供非空
数组边界证据。新增 retrieval capability 时，须同时接入生产 decoder 回放，
覆盖请求、结果和错误；仅注册 schema 或通过生产路由测试不代表跨语言证据完整。
索引维护请求在 durable operation admission 前按共享契约校验，非法请求直接返回
`invalid_request`，不创建任务。embedding 的 Host 结果同样先经闭合契约校验，
再交给检索应用检查向量关联与维度；非法返回值保留原有失败语义，不生成替代向量。
identity 文本上限按 Unicode code point 计数；显式空 library scope 保持为空，
不扩大到当前库或全部库。
结构探针按修改路径复制对象与数组，其余子树只读共享，避免为单字段变异
反复深拷贝无关的大字段；同一种子的重复行也必须保持探针间隔离。
三平台 CI 在覆盖失败时也保留协议报告、执行收据和有界观察样本。

### Workflow 进度反馈

交互式 hook 可调用 `host.notifications.createProgress({ text, progress? })`，
返回仅含 `update({ text?, progress? })` 和 `close()` 的控制器。进度范围为
0–100；省略进度时显示阶段文字，更新时省略进度会清除旧进度。文本最长
4096 字符，同一 caller 的普通 toast 与进度 toast 共用五条可见配额。
更新按 100 ms 合并；关闭、用户点击关闭、run scope 释放或插件关闭都会终止
该控制器，迟到更新不再显示。关闭只关闭 UI，任务终态仍由原结算通知负责。
非交互调用返回 `interaction_required`；无可用窗口时返回 inert 控制器。

`WorkflowCallControl.onProgress` 接收 `{ phase, completed, total?, unit }`，
其中 `unit` 为 `items` 或 `bytes`。回调只用于观察，抛错不会改变操作结果；
取消仍使用 `signal`。文献物化报告 `materialize` 条目数，归档报告 `measure`
和 `archive` 文件数；百分比表示当前阶段，不推算整个 workflow 的剩余时间。
Zotero 归档依赖原生异步 ZIP writer，能力缺失返回 `unavailable`。临时 ZIP
完成、校验并检查取消后才替换目标文件，失败保留旧目标。

### Managed Note 与文献工件

`library.getNoteDetail` 返回可区分的 union。普通笔记提供 `content`；受管理
笔记提供 `noteKind`、完整 `payload`、UTF-8 序列化字节数和 revision，不提供
原始 HTML。语义读取上限为 1 MiB；50 KiB 是下游 ToolResult 的独立预算。

Custom 和 conversation 通过 `managedNotes.writeCustom` /
`writeConversation` 写入 title 与 Markdown；新建可产生多个同类笔记，更新
必须指定同类、同父条目的笔记。Digest、References、Citation Analysis 与
Literature Score 使用 `literatureArtifacts` 的四个 upsert；同父条目同类型
存在多个笔记时返回冲突，调用方不能选择第一个或自动删除重复项。

文献分析使用 Workflow 本地 `literatureArtifacts.applyAnalysis` 提交父集合。
References 与 Citation 共用操作身份与终态证据，调用方通过
`mutations.getOperation` 观察结果。这个组合入口不属于 Bridge/MCP 的公开操作。
重跑时，已有有效工件的条目键继续用于更新。同类工件仅剩一个可按受管元数据
识别的失效旧件时，事务写入新的受管笔记，验证通过后再将旧笔记移入回收站，
原附件保留在旧笔记下。无法唯一确认的同类替换目标会在写入前报冲突。
回收失败以 `repair_required` 结算，已验证的新件可供正常读取。
内置 literature-analysis 会显式启用 Citation snippet 压缩：默认上限为 512 个
Unicode code point，最终 envelope 若仍超限则由 Broker 继续收紧。返回值携带压缩
计数与最终上限；sidecar 只接收已经落库并带 References basis 的 Citation payload。
直接 Citation upsert 不启用该策略，仍严格拒绝超限输入。
普通 `notes.create` / `updateContent` 不能承载受管理标记或改写 Managed Note。

References 使用闭合的 `source_reference_artifact.v1`：引用身份为
`sourceReferenceId`，书目字段在 `bibliography`，提取证据在 `extraction`，
匹配字段在 `matching`。导入和编辑保留已有身份；新提取记录分配不依赖位置或
内容的身份。Citation 使用 `citation_analysis_artifact.v1`，保留 meta、summary、
timeline、items、unresolved 及 mention 证据；References basis 由运行时计算，
报告 Markdown 是派生结果。包内不得另行 normalize、重建旧 wrapper 或反向导出。

Literature Score 接收闭合的 `literature_score.v1` / `literature_score.v2`。
v1 保留论文类型；v2 保留 producer 的学科、profile、分类置信度与理由。
写入、导入和导出保持原版本，历史 v1 不推断 profile。评分笔记按版本渲染，
六维表格共用评分笔记渲染器；雷达图由图片准备 scope 的单次 ChromeWorker
直接绘制六维数据为 PNG，再由 Broker 嵌入为 note-child 图片附件。普通 apply、
score-only 和直接 upsert 使用同一图片准备与清理逻辑；Bundle 保真导入保留其
可见 HTML 与图片。替换只清理当前笔记拥有的旧雷达，不影响 payload 或其它
图片。worker 不可用或绘制失败时保留评分正文、维度表与 payload；取消、超时
和资源预算耗尽终止写入。修复前已缺图的笔记可通过显式评分 upsert 重建；
完整有效的评分仍遵守 workflow 跳过策略，不会仅因缺图自动重跑。
Synthesis quality 摘要保留既有状态、版本、
rubric、聚合分、prior、hash 和诊断，仅在 v1 投影 `paper_type`；
完整分类通过 score payload 读取。

Bundle 的可见 HTML 和 note-child 图片字节由私有 transfer adapter 保真传输；
canonical JSON/Markdown 文件是只读投影。识别到旧格式时，普通 Import 使用
迁移 converter 的预览与显式确认；库内迁移由 Dashboard 的 Migrations 入口管理。

## Workflow Package Schema

包索引 `workflow-package.json` 的唯一契约来源：

- `src/schemas/workflow-package.schema.json`

字段约束：

- `id`（必需）：包标识符，非空字符串
- `version`（必需）：版本号，非空字符串
- `workflows`（必需）：子 workflow ID 数组，至少一个元素
