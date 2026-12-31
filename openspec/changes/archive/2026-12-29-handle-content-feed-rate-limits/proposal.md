# Proposal

## Why

Linux 上的 Zotero 10 在读取固定版本的 stable 订阅时收到 HTTP 429，响应未提供 Retry-After。启动检查和安装前检查还可能同时读取同一订阅，增加请求量。

## What Changes

- 相同频道、相同有序来源的并发检查共享一次订阅读取，结束后释放。
- 主源限流时优先切换备用源。仅有官方单源或已到最后一个自定义源时，在剩余时间内最多重试一次。
- 在来源失败记录中保留 HTTP 状态，便于区分限流和其他请求错误。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `content-package-subscription` 的有界回退要求增加并发检查和限流处理场景。

## Impact

涉及订阅模块、共享等待工具、嵌入服务对 Retry-After 的解析和订阅测试。沿用原有频道配置、ZIP 校验与安装状态格式。
