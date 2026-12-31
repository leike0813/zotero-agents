# Proposal

## Why

内置 Pi 的 Skill Run 在模型只回复文字、或提交被拒后用文字结束时，立即以 `skill_result_not_submitted` 失败。离线脚本给出后续合法提交，当前运行仍会提前结束。

## What Changes

- Auto 与 Interactive 在原任务内共享三次纠正机会，给出安全的校验反馈。
- 纠正期间仅允许核对、修复工作区文件和显式重交。保持原有执行预算、取消、恢复和结算边界。
- 在既有回执中记录实际纠正次数，耗尽后保留可追溯的失败原因。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `pi-skill-run-integration` 在封存之前处理漏交和错交，明确纠正权限与终态。

## Impact

涉及 Pi 的运行循环、Skill Run 协调器、工作区工具、离线测试和验收指南。保持现有提交协议、Workflow 写回、普通对话、ACP 和外部 SkillRunner 行为。
