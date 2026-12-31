# Proposal

## Why

Pi 长任务仍在执行时，工作区可能停在旧消息，切回标签后仍看不到新结果。用户向上阅读历史时，隐藏的长正文会拉高滚动条估算，延迟到达的滚动事件还可能让视口跳回底部。

## What Changes

- 让 Pi 会话与技能运行的实时事件和分页读取使用相同的可见条目、身份和状态。重读期间保留流式消息，防止旧快照覆盖新内容。
- 按实际页长处理受字节预算限制的尾页。切回同一文档的同一会话时刷新内容并保留阅读位置。
- 明确两种布局的思考行默认折叠。增量渲染后仍可展开和翻页，用户上滚时停止跟随底部。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `assistant-sidebar-ui`：修正普通模式下的思考预览说明，补充虚拟行高、历史加载和滚动跟随行为。
- `assistant-workspace-publication-data-plane`：明确 Pi 发布与重读的一致性、短尾页追加和标签重新激活规则。

## Impact

涉及 Pi 运行与会话、可重建的分页索引、工作区发布协调器和共享侧栏渲染器。保留现有消息协议、历史 JSONL 和 SkillRunner 的纯快照发布方式，不增加依赖。

本变更补记[诊断报告](../../../artifacts/assistant-workspace-transcript-and-scroll-diagnosis-2026-12-23.md)中的修复。普通模式默认折叠的文字更正已在工作区主规格中，增量规格保留完整要求供归档核对。
