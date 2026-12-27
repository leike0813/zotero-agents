## Why

重启后任务可能仍显示运行中，实际已无法加载快照或模型。部分写回受阻的任务提供无效的恢复操作。

## What Changes

- 逐任务报告恢复失败，保留原任务、预算和已完成结果。
- 按执行和写回阶段提供诊断及可执行操作，核查网络错误的重试语义与多子代理取消清理。

## Capabilities

### New Capabilities

### Modified Capabilities

- `pi-skill-run-integration` — 启动恢复和写回受阻时的可见状态与操作。

## Impact

涉及 Pi Skill Run 协调器、Workspace、故障解释和测试。沿用原持久化协议，不自动重试模型或重放写回。
