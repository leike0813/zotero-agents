# Open Design 侧人工验收与降级方案

本文件记录需要在真实 Open Design（本机验证版本 0.27.2）中由人确认的行为，以及
任一项不成立时的降级路径。自动化测试不覆盖这些行为。

## 待确认项

1. **外部根目录链接**：`od project import-folder <输出根>` 是否以外部 `baseDir` 链接
   该目录，而不是复制内容。
2. **运行时身份可批注**：页面由 JS 渲染，批注身份由运行时写入 `data-od-comment-id`。
   在这种节点上能否创建元素级 Comment，并能被 `od comment pull --json` 读回。
3. **重新生成后的锚定**：改源码并 `refresh` 后，既有批注是否仍锚定到同一元素；
   是否必须先执行 `files prepare-comments`。
4. **外部目录变更**：输出根内文件变化时 Preview 是否自动刷新；2 MiB HTML 守卫的
   实际作用范围。
5. **嵌套 iframe**：在 `assistant-shell` 与 `workspace` 页面的子帧内能否做元素级批注。

## 验收步骤

1. 启动 Open Design 桌面端，确认守护进程可达：
   `npm run annotation:ui:status` 输出 `daemon: reachable`。
2. `npm run annotation:ui:generate`、`npm run annotation:ui:check`（必须 `ok`）。
3. `npm run annotation:ui:import`，记录返回的项目 id。
4. 在 Preview 中打开 `pages/dashboard/index.html`：
   - 用 Comment 批注一个按钮或面板；
   - 用 Mark 批注一段文本。
5. `npm run annotation:ui:pull`，确认两条批注分别落到 `resolved` 与 `unresolved`
   （Mark 通常没有元素身份）。
6. 修改该元素对应的源码，`npm run annotation:ui:refresh`，在 Preview 中确认页面
   更新且批注仍指向同一元素。
7. 对 `assistant-shell` 与 `workspace` 重复第 4 步，确认子帧内批注是否可用。

## 降级方案

- 第 2 项不成立（运行时身份无法创建元素批注）：改为生成时静态预渲染页面并写入
  身份，批注退回文件级 + `htmlHint`/文本映射；`pull` 的 `unresolved` 条目按文本
  片段定位源码。
- 第 3 项不成立（重新生成后批注丢失）：`refresh` 后提示用户重新批注，并保留
  `pull` 产出的历史工作清单作为改动依据。
- 第 5 项不成立（子帧内不能元素批注）：以子界面独立页面（`assistant-acp-chat` 等）
  为批注入口，组合页面仅用于查看整体布局。
- 第 1 项不成立（import-folder 复制目录）：把输出根作为项目目录直接打开，
  并在每次 `refresh` 后重新导入；不要手工复制生成物到别处。
