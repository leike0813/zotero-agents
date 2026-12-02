# 交互式文献解读

## 用途

围绕论文提问，也可以请 Agent 把想复习的内容整理成学习笔记。

:::tip 查看证据依据
回答会对照来源证据核验。引用和不确定性标记便于你查看依据并判断可信度。
:::

## 适用场景

- 阅读论文时有不理解的概念或术语
- 想深入了解论文的某一部分（方法、实验、推导）
- 与 AI 一起梳理论文的思路和贡献

## 输入约束

| 约束类型 | 说明 |
|---------|------|
| 输入单元 | 附件（attachment） |
| 接受类型 | `text/markdown`、`text/x-markdown`、`text/plain`、`application/pdf` |
| 每父条目限制 | 最多 1 个附件 |
| 来源选择 | 同时选中父条目与附件时以父条目为准。优先 Markdown；同类文件按 `createdAt` 最早、文件名稳定排序。多个 Markdown 中，与最早 PDF basename 相同者优先，否则取最早 Markdown；无 Markdown 时取最早 PDF。每个父条目只处理一个来源。 |

### 触发方式

- 需要指定确切来源时，直接选中一个 PDF 或 Markdown 附件
- 选中父条目时按上述规则确定来源；每个父条目只处理一个附件

## 运行过程

```
1. 构建请求
   └── 上传源文件到所选的 Skill-Runner 或 ACP 后端
       └── 调用 skill_id: "literature-explainer"

2. 后端处理
   └── 启动 interactive 模式
       └── 打开 Dashboard 聊天面板

3. 用户交互
   └── 在 Task Dashboard 中与 AI 对话
       └── 可发送消息、查看回复

4. 结束对话
   └── 准备结束时，告诉 Agent 可以结束对话。
```

### 交互流程

1. Workflow 启动后，Task Dashboard 会自动打开聊天面板
2. 在聊天输入框中输入问题或指令
3. AI 回复会实时显示在面板中
4. 需要保留学习笔记时，在对话中提出。
5. 准备结束时，告诉 Agent 可以结束对话。

## 预估耗时

取决于对话轮数。文献加载和初始化约需 1-2 分钟，之后的对话实时进行。

## 模型建议

🟡 建议使用**有网络搜索能力**的模型。Literature Explainer 内置证据验证机制——如果模型能联网验证论文中的引用和事实，验证质量会大幅提升。无法联网时验证功能会严重受限，但仍可进行基于文献内容的推理和问答。

## 运行产物

任务完成并返回学习笔记后，Zotero 会在父条目下新建一份笔记。

- 类型：`data-zs-note-kind="conversation"`
- 内容：问答历史记录（HTML 格式），可作为学习笔记保留

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="文献解释器学习笔记" title="文献解释器学习笔记" loading="lazy" /><figcaption>文献解释器学习笔记</figcaption></figure>

## 参数

| 参数 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `language` | string | 对话语言 | `zh-CN` |

可选值：`zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`de-DE`、`fr-FR`、`es-ES`、`ru-RU`，支持自定义输入。

## 依赖

- **后端**：Skill-Runner 或 ACP，在 workflow 运行设置中选择
- **Skill**：所选后端需可用 `literature-explainer` skill

## 相关工作流

- [文献分析](#doc/workflows%2Fliterature-analysis) — 自动生成文献摘要（建议先执行）
- [深度阅读](#doc/workflows%2Fliterature-deep-reading) — 生成结构化精读视图
