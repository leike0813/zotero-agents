## Why

开发构建反复把多平台二进制提交到源码和预构建分支，Gitee 已超额。源码检出需要能独立恢复已验证产物。

## What Changes

- Git 持有源码、构建身份和回执，开发产物按期清理，正式资产长期保留。
- 为构建恢复和提交范围提供校验。在隔离仓库演练清洗，正式迁移另行授权。

## Capabilities

### New Capabilities

- `native-artifact-lifecycle` 管理跨平台构建产物与源码历史。

### Modified Capabilities

## Impact

涉及插件构建、组件发布、CI、工作树与三仓迁移。已发布 XPI 和标签文件树保持原样。
