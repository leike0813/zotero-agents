# Spec Delta

## Purpose

在官方主源不可达时安全获取同一频道的内容。

## MODIFIED Requirements

### Requirement: Official content SHALL resolve authoritative subscription feeds

The plugin SHALL treat official workflows and plugin-side skills as installable content package artifacts fetched from a content feed rather than as XPI-bundled runtime content.

#### Scenario: Stable feed is the default user source

- **WHEN** the plugin resolves the default content feed
- **THEN** it SHALL use the stable channel and read GitHub before trying enabled official mirrors

#### Scenario: Users can switch visible subscription channels

- **WHEN** the preferences UI displays official Workflow package controls
- **THEN** it SHALL allow stable or beta and expose dev only in debug mode

#### Scenario: Dev channel falls back outside debug mode

- **WHEN** dev is configured and debug mode is disabled
- **THEN** the effective channel SHALL be stable

#### Scenario: Feed branch remains lightweight

- **WHEN** official Workflow packages are published
- **THEN** ZIP artifacts SHALL be release assets and content-feed SHALL contain metadata rather than long-lived ZIP blobs

#### Scenario: Primary feed succeeds without waiting for the mirror

- **WHEN** the primary feed is valid
- **THEN** the plugin SHALL use that feed immediately without requesting the mirror feed

#### Scenario: Primary feed is unavailable

- **WHEN** the primary feed fails or times out
- **THEN** the plugin SHALL try the configured mirrors within the remaining deadline and preserve per-source failure diagnostics

#### Scenario: Feed mirror asset URLs may differ

- **WHEN** the selected feed declares mirrors with different asset URLs
- **THEN** identical size and digest SHALL remain the package identity required of every downloaded candidate

### Requirement: Official content packages SHALL declare compatibility

Official content packages SHALL declare package version, content API version,
and semver compatibility ranges for plugin, content API, and Zotero runtime.

#### Scenario: Incompatible package is not installed

- **WHEN** a feed package requires a plugin, content API, or Zotero version that
  the current runtime does not satisfy
- **THEN** the plugin SHALL report the incompatible requirement
- **AND** it SHALL not download or install the package.

#### Scenario: Feed-directed rollback is allowed

- **WHEN** the authoritative primary feed or a verified newer official publication points to a package whose version is lower than the
  installed package
- **AND** the artifact digest and compatibility constraints are valid
- **THEN** the installer SHALL allow the replacement.

#### Scenario: Rollback target is controlled by the feed

- **WHEN** a user wants to roll back the official Workflow package
- **THEN** the plugin SHALL install only the package currently selected by the
  chosen channel feed
- **AND** it SHALL NOT expose arbitrary URL, revision, or local-history rollback
  targets in the preferences UI.

#### Scenario: Content package 0.7.4 supports Zotero 10

- **WHEN** stable or beta selects official Content Package 0.7.4
- **THEN** the package SHALL require plugin `>=0.8.0`, content API `^3.0.0`, and Zotero `>=7 <11`
- **AND** Zotero 10 SHALL be allowed to install the package
- **AND** Zotero 11 and later SHALL be rejected by the compatibility check.

## ADDED Requirements

### Requirement: 备用订阅必须识别发布顺序

插件 SHALL 按频道识别有效的官方发布，拒绝早于已知发布的镜像及同发布身份下有冲突的包。首次安装 SHALL 使用随插件提供的频道基线或更新的可验证发布。无法确定最新状态时 SHALL 明示来源和限制。

#### Scenario: 主源不可用且首个镜像落后

- **WHEN** 主源超时，第一镜像为 0.7.4，已知 stable 基线为 0.8.11，另一镜像提供与基线匹配的 0.8.11
- **THEN** 插件 SHALL 跳过旧镜像并从有效镜像完成安装，保留旧镜像诊断

#### Scenario: 所有可达镜像均无有效证据

- **WHEN** 镜像仅返回旧发布、错误频道、不可验证的发布或冲突摘要
- **THEN** 插件 SHALL 报告每个来源的原因，保留现有安装和已知发布记录，首次安装不得落入旧包

#### Scenario: 同一频道正式回滚

- **WHEN** 经验证的更新发布明确指向兼容且摘要正确的旧版本
- **THEN** 插件 SHALL 允许回滚并记录新的发布顺序，之后不得被更早发布覆盖

### Requirement: 备用下载必须独立可用

插件 SHALL 在既有 feed 总预算内尝试多个来源，并对同一包的显式下载地址去重、逐个校验。用户自定义源 SHALL 保持其配置范围。

#### Scenario: 国内网络无法访问 GitHub

- **WHEN** GitHub 的订阅及下载域名均不可达，国内镜像提供有效订阅和完整包
- **THEN** 插件 SHALL 在无需登录、改偏好或访问 GitHub 的情况下完成安装，显示最终来源

#### Scenario: 下载源失败后继续

- **WHEN** 首个下载返回登录页、404、超时或摘要不符
- **THEN** 插件 SHALL 继续尝试剩余同一身份的地址，全部失败时保留原安装

#### Scenario: 已有自定义订阅

- **WHEN** 用户已指定私有主备地址或验收环境将两者固定到同一地址
- **THEN** 插件 SHALL 去重并仅访问指定订阅地址，不追加默认公共订阅源
