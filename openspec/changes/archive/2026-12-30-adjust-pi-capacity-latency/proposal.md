# Proposal

## Why

Windows 6 槽混合负载的两次生产构建测得事件循环 P95 为 190 ms 和 181 ms。维护者接受该负载下的响应水平，同时要求保留长停顿、前台准入和内存约束。

## What Changes

- 将双平台 Pi 混合负载 P95 上限从 100 ms 调整为 200 ms，包含边界值。
- 保留原始记录和失败结论，按新候选重新采集证据。

## Capabilities

### Modified Capabilities

- `pi-release-evidence`：明确容量探索和最终测量的延迟判定。

## Impact

影响性能探针、发布门禁共用的阈值、边界测试和验收文档。插件执行、并发配置和持久化行为保持不变。
