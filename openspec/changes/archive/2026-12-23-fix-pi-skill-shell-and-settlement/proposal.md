# Proposal

## Why

一次开启自动批准的内置 Agent 任务在约 20 分钟内发起 205 次模型调用。PowerShell 请求中有 125 次被策略拒绝，另有 71 次违反独占批次要求。最终 Skill 返回了符合输出格式的错误对象，Workflow 写回失败，工作区却显示已完成。

## What Changes

- 原生 Shell 接入现有审批，提示独占调用，并在同类拒绝持续且没有进展时停止派发。
- 在首次模型调用前准备 Python 解释器和依赖，让脚本能从任务目录运行。
- 保留结构化失败结果并停止写回。列表和选中面板结合 Provider 结果与写回回执显示状态，重开后遵循相同规则。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `pi-skill-run-integration` 约束内置 Agent 的命令权限、运行准备、无进展终止和任务结算。

## Impact

涉及 Pi 工具网关、原生命令执行、运行循环、任务协调器、历史索引和工作区。复用 ACP 依赖探测，保持外部后端、MCP 和前台控制的权限边界。无需修改 Skill 包或重跑历史任务。
