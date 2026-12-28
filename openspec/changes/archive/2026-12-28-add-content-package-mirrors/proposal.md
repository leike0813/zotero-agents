# Proposal

## Why

GitHub 的 stable、beta 已发布 0.8.11，Gitee 仍返回 0.7.4，且订阅中列出的 Gitee 0.8.11 stable ZIP 返回 404。用户在国内无法直连 GitHub 时，可能读到过期版本或根本无法完成安装。

## What Changes

- 保留 GitHub 作为官方发布源，优先免费托管。逐一评估 Gitee、GitCode、AtomGit，目标至少两条独立备用路径。每个平台通过自动发布、匿名下载和中国大陆直连安装实测后才启用。
- 在现有内容包发布中自动同步所选频道的 ZIP、校验和与订阅文件，逐源公开回读。失败可单独补同步，未验证的地址不进入新订阅。
- 插件按频道选择可信来源，限制等待时间，区分落后镜像和官方回滚，保留自定义订阅设置。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `content-package-release` 扩展内容包发布、同步和验证。
- `content-package-subscription` 扩展订阅与下载回退，保护已安装内容。

## Impact

涉及 `.github/workflows/publish-content-feed.yml`、`scripts/content-package/`、`scripts/sync-gitee-publication.ts`、订阅偏好与 `contentPackageSubscription.ts`、工具测试和发布文档。仅涉及官方工作流与技能包，不同步插件、原生组件或 SkillRunner。新增托管和写入凭据须在实际接入前落实。
