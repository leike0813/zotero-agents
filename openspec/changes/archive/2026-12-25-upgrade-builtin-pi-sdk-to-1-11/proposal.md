# Proposal

## Why

当前 Pi owner 需要从 core/ai 1.0.0 升级到精确的 1.11.0。升级必须保留既有 profile 数据和独立模型目录 seed，并确保 Pi runtime 继续在 Zotero browser 环境运行。

## What Changes

- 将 `@earendil-works/pi-agent-core` 和 `@earendil-works/pi-ai` 精确固定到 1.11.0。
- 维持执行 SDK 与模型目录 seed 的独立生命周期；不因 SDK 升级重置 seed、缓存、配置或用户选择。
- 验证 1.11.0 的请求准备、工具声明、完整消息、用量和终态仍经项目拥有的 runtime 接口归一化。
- 验证 Zotero browser bundle 不需要 Node.js runtime，既有浏览器隔离边界保持有效。
- 将新版本的验证绑定到新候选；1.0.0 阶段结果保留为历史证据。

## Capabilities

### Modified Capabilities

- `builtin-pi-runtime-spine`: 升级后仍使用项目拥有的 browser-compatible runtime 接口。
- `builtin-pi-provider-configuration`: 执行 SDK 与独立目录 seed、profile 配置和缓存保持分离。

## Impact

影响 Pi SDK 精确依赖、锁文件、runtime/provider adapter 和候选验收文档。无 seed 自动迁移、用户数据重写或运行时平台扩展。
