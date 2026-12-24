# Proposal

## Why

内置 Pi 对话没有可用的 Skill 目录。Workflow 虽然把主 Skill 正文交给了模型，原生文件工具却无法读取同包参考资料，导致 tag-regulator 等任务转向权限更高的 Shell 查找文件。

## What Changes

- 两个入口共用项目注册表。初始目录仅列有效 ID 和 `SKILL.md` 顶层 `description` 原文，省掉路径和多余字段。禁止缩写、截断、翻译、另造短文案或回退到 `runner.json`。
- 提供 `skill({name})`。Conversation 按需激活，Skill Run 自动激活 Workflow 指定的主包并允许按需激活辅助包。每个 owner 独立保留指令，压缩和恢复后正文仍完整且仅出现一次。
- 以激活的包为授权单元。已有读取和搜索工具通过 `skill://` 访问受管文件。已有 Shell 按调用绑定一个包，复用运行时准备和审批，支持不同语言的脚本。
- Pi 不再为新任务生成 ACP 共享目录或工作区 wrapper。保留共享的准备、结果验证及写回契约。

## Capabilities

### New Capabilities

- `pi-native-skill-activation` — 固定目录、显式激活、owner 隔离及包身份。

### Modified Capabilities

- `pi-turn-preparation` — 按激活记录投影完整指令，计入上下文预算并跨压缩保留。
- `pi-skill-run-integration` — 主包自动激活、辅助包边界及独立于 ACP 的准备路径。
- `pi-trusted-native-execution` — 虚拟资源只读访问和按包绑定 Shell。

## Impact

涉及插件 Skill 注册表的 frontmatter 读取、Pi 两个入口、owner 持久记录、上下文准备、原生工具与网关、相关测试和开发文档。沿用现有注册表来源与优先级。保留 ACP、SkillRunner、Host Bridge 保留 ID、子代理工具上限及既有任务结果契约。无新增依赖、操作系统沙箱、通用 Skill 发现、独立脚本工具或安装信任界面。
