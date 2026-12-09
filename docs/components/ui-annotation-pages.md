# UI 批注页

把只读 UI Harness 的真实界面导出为可在 Open Design Preview 中打开、并用原生
Comment/Mark 批注的独立页面；批注读回后映射到源码位置，形成「生成 → 批注 →
读回 → 改源码 → 刷新」的闭环。

操作流程见项目级 Skill `.agents/skills/ui-annotation-pages/SKILL.md`；本文件记录
设计与边界。

## 页面形态

- 每个界面一个扁平单文档 HTML，输出为文件夹 `pages/<surface>/index.html` +
  `assets/`。不使用单文件内联，因为 Open Design 对预览文档有 2 MiB 守卫，且
  KaTeX 字体等资源需要独立文件。
- 页面内由**静态宿主**冒充插件宿主：安装各界面查找的桥接对象，patch
  `window.postMessage` 消费页面 → 宿主消息，向页面自身投递宿主 → 页面消息，
  并重放录制夹具。未知动作返回 `annotation-fixture-unavailable` 并记入
  `window.__zsAnnotationActionLog`，从不执行真实宿主逻辑。
- **不修改任何生产 UI 代码**。页面脚本顺序固定为 fixtures → page-config →
  annotation-host → vendor → surface bundle；`pageBuilder.rewriteSurfaceHtml`
  会把原页面 head 中的外链脚本统一移到 body 末尾。
- 页面按运行时条件选择传输方式（宿主装了桥接就走桥接，否则发消息信封），录制
  时的选择可能与批注页不同。静态宿主在精确签名缺失时会按另一传输的等价签名
  重试，仍缺失才记为 `annotation-fixture-unavailable`。
- 组合界面保留 iframe：`assistant-shell` 的三个子帧指向生成的子页面；
  `workspace` 在收到 `dashboard-mount-ready` / `synthesis-mount-ready` 时由静态
  宿主在 `#dashboard-mount` / `#synthesis-mount` 运行时创建子帧。子页面以
  `?zs-annotation-embedded=1` 打开，此时不再自建宿主，由外层页面托管。

## 身份与锚点

- 结构化 anchor：自界面根向下的 `tag[#id][稳定属性]:同签名兄弟序号` 路径，
  **不含文本**，因此改文案、改样式不会改变 anchor。
- 批注身份是由 `(namespace, anchor, salt)` 确定性派生的 UUID，写入
  `data-od-comment-id`；同时写入 `data-zs-anchor` 以便回读。
- 重新生成时先从上一版页面 HTML 采纳 `data-od-comment-id`（Open Design 在
  `prepare-comments` 时会把身份写进文件），冲突时派生新身份。
- 已删除的 anchor 不会复用旧身份（派生值不同），但当前没有显式 retire 机制。

## 源码定位

- Preact 界面：esbuild 以 `jsxDev: true` 打包，并把 `preact/jsx-dev-runtime`
  别名到 `src/modules/harness/annotation/jsxSourceRuntime.ts`，给宿主元素注入
  `data-zs-src="<仓库相对路径>:<line>:<column>"`。
- 命令式 DOM：回退到「最近带源码的祖先 + 结构路径 + 文本片段」。
- 精度分三级：`exact`（元素自带源码位置）、`nearest-ancestor`（祖先带源码位置）、
  `structural`（只有结构路径）。
- 静态 HTML 或命令式 DOM 构成的界面在 `surfaces.ts` 里声明 `fallbackSource`（归属
  文件），写入 `state.json`。这类界面的锚点没有源码位置，批注回读时落到文件级。

## 生成流程

`scripts/ui-annotation/generate.ts`：

1. 读夹具 `<fixtureRoot>/<surface>.json`；缺失则该界面失败（`fixture-missing`）。
2. esbuild 打包 surface bundle 与 annotation host bundle。
3. 改写 HTML 与 CSS 的资源引用，把资源复制到页面自己的 `assets/`。
4. 写入 `.staging/<surface>-<pid>/`，再与既有 `pages/<surface>/` 原子替换。
5. 用 Playwright（本地 loopback 静态服务，保证子帧同源）打开页面，读取
   `window.__zsAnnotation.collect()` 导出 identities 与 source map。
6. 写 `state.json`；失败界面保留上一版页面与上一版状态条目。

共享前提失败（浏览器不可用）时整批中止且不写任何文件。

## 批注回读

`scripts/ui-annotation/pull.ts` 只读：

- `od comment pull <projectId> <conversationId> --json` → 批注列表。
- 身份取自 `elementId`（`cmt:<uuid>` 或裸 UUID）或 `selector` 中的
  `data-od-comment-id`。
- 由身份反查 anchor，再查 `state.json` 的 source map 得到源码位置。
- 结果分三类：`resolved`（有源码位置，或界面声明了归属文件）、`needs_reanchor`
  （身份不在状态里，或只有结构路径且界面没有归属文件）、`unresolved`（无元素身份
  或页面未生成）；文本漂移只加 `text-drift` 标记，不改变分类。
- 落到归属文件的条目 `source` 为空、`sourceFile` 为归属文件，并带 `source-file-only`
  原因码。
- 输出 `.scaffold/ui-annotation/pull/<timestamp>.md`（工作清单）与 `.json`。

## 夹具录制

`scripts/ui-annotation/capture.ts` 用 Playwright 打开只读 Harness，只观察不干预：

- 录制器作为 init script 注入**每一个帧**并立即开始记录，驱动只读取目标帧；这样
  帧与宿主的初始握手不会漏掉。
- 出站消息在**接收窗口上旁听**（过滤 `event.source === window`），不包装
  `postMessage`：跨帧安装的包装函数会把消息来源改写成定义它的那个帧，宿主按
  `event.source` 归属消息的逻辑会整体失效。
- 桥接对象（`postMessage` / `sendAction`）在帧自身 realm 内包装，记录动作与结果。

## 目录

```
src/modules/harness/annotation/   浏览器端：夹具类型、静态宿主、打标、源码映射、页面入口
scripts/ui-annotation/            Node 端：od、sanitize、paths、surfaces、state、
                                  fixtureBuilder、pageBuilder、generate、check、pull、
                                  capture、cli
tests/ui/3xx-ui-annotation-*.test.ts  单元测试（Node + jsdom）
tests/fixtures/ui-annotation/     去标识化夹具（可提交）
.scaffold/ui-annotation/          生成页、state.json、pull 清单（gitignore）
```

## 已知限制

- Open Design 侧行为（外部根目录链接、运行时身份能否创建元素批注、重新生成后的
  锚定、外部目录变更是否自动刷新、子帧内元素批注）尚未实机验证，验收清单与降级
  方案见 `.agents/skills/ui-annotation-pages/references/manual-acceptance.md`。
- 夹具是录制重放：未录制的交互返回不可用，页面仍可渲染已录制状态。
- 浏览器导出依赖 Playwright Chromium；`annotation:ui:check` 与状态读取不需要浏览器。

## 验证

```powershell
npx tsx node_modules/mocha/bin/mocha "tests/ui/3*-ui-annotation-*.test.ts" --timeout 60000
```
