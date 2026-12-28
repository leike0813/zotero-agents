# Proposal

## Why

内置 Agent 已有 DeepSeek 官方模型连接，用户希望直接用这份凭据搜索网页。ChatGPT 登录回调页也需要说明授权进度。另有用户报告重启后反复提示重新授权，已复现新凭据写入后刷新标记残留导致的误报。

## What Changes

- 新增默认关闭的 DeepSeek Web Search，复用官方模型卡片所属连接，保留来源优先级、计费提示和独立测试。
- 用带项目图标的居中页面反馈回调状态，引导用户返回 Zotero 确认登录结果。
- 启动时按账号核对已保存的刷新结果，恢复已确认的授权，隔离无法确认的账号。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `pi-brokered-web-tools` 覆盖 DeepSeek 官方搜索的连接绑定、请求边界与结果。
- `pi-chatgpt-auth` 覆盖浏览器回调反馈和启动时的凭据恢复。

## Impact

涉及内置 Agent 设置、搜索来源契约、受控 HTTP 请求、ChatGPT 授权和相应测试。沿用现有凭据存储与注册结构，无新增依赖。启用或测试 DeepSeek 搜索可能产生费用。
