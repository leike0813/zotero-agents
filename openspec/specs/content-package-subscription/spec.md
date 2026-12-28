# content-package-subscription Specification

## Purpose

Define how the plugin checks subscription feeds, selects a compatible workflow and skill package, and verifies and installs it while preserving the previous installation on failure.

## Requirements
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

- **WHEN** the feed points to a package whose version is lower than the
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

### Requirement: Content package installation SHALL be verified and transactional

The installer SHALL verify package identity, channel, digest, and managed paths
before replacing the effective official content roots.

#### Scenario: Valid package installs official workflows and skills

- **WHEN** a package digest matches the feed artifact digest
- **AND** the package manifest is valid for the requested channel
- **THEN** the installer SHALL replace the official workflow and skill roots
- **AND** it SHALL persist install state for the installed package.

#### Scenario: Install state is stale when files are missing

- **WHEN** the install state file exists
- **AND** the official workflow root no longer contains a recognizable
  `workflow.json` or `workflow-package.json`
- **THEN** the package status SHALL treat official content as not installed
- **AND** it SHALL report stale install-state diagnostics instead of showing the
  package as installed.

#### Scenario: Unsafe package paths are rejected

- **WHEN** a package zip entry is absolute, traverses directories, or is outside
  `content-package.json`, `workflows/`, or `skills/`
- **THEN** the installer SHALL reject the package
- **AND** the previous installed official content SHALL remain effective.

### Requirement: Registry SHALL merge official, dev-local, and user content

Workflow and skill registries SHALL load official subscription content first,
then local development content, then user content.

#### Scenario: Dev-local content is available without debug mode

- **WHEN** `ZOTERO_AGENTS_CONTENT_DEV_ROOT` is set or
  `<runtimeRoot>/content/dev-local` exists
- **THEN** the registry SHALL scan `workflows_builtin` or `workflows` and
  `skills_builtin` or `skills` beneath that root
- **AND** debug mode SHALL control only whether `debug_only` entries are
  visible.

#### Scenario: User content has highest precedence

- **WHEN** official, dev-local, and user roots define the same workflow or skill
  id
- **THEN** the user entry SHALL be effective
- **AND** lower-priority entries SHALL be reported as shadowed diagnostics where
  the registry exposes such diagnostics.

#### Scenario: Default user content directories are created on startup

- **WHEN** plugin startup runs with empty user workflow and skill directory
  preferences
- **THEN** it SHALL create `<runtimeRoot>/content/user/workflows`
- **AND** it SHALL create `<runtimeRoot>/content/user/skills`.

#### Scenario: Debug-only content is hidden outside debug mode

- **WHEN** debug mode is disabled
- **THEN** `debug_only` workflows and skills SHALL not enter the effective
  registry even if they were installed from a dev feed.

### Requirement: Runtime package SHALL not include official content roots

The plugin build artifact SHALL not ship `workflows_builtin/**` or
`skills_builtin/**` as runtime assets.

#### Scenario: Startup does not synchronize packaged content

- **WHEN** plugin startup runs
- **THEN** it SHALL not copy packaged built-in workflow or skill files into the
  runtime data directory
- **AND** registry scans SHALL use installed official content plus dev-local and
  user roots.

### Requirement: Official content installation SHALL expose shared progress

Official Workflow package installation SHALL expose a shared progress snapshot with coarse stages and byte progress during downloads for all install UI surfaces.

#### Scenario: Installer reports coarse stages

- **WHEN** official content installation runs
- **THEN** it SHALL report feed checking, download, verification, extraction, staging, promotion, state writing, registry refresh and completion with stable stage id, current step, total step count, percent and fallback label

#### Scenario: Preferences reuses the shared progress

- **WHEN** Preferences is open during installation
- **THEN** it SHALL show the shared progress snapshot and hide the progress row when no install is active

#### Scenario: Download reports bytes and attempts

- **WHEN** package bytes arrive
- **THEN** progress SHALL report received bytes, expected total bytes and the active attempt index/count and advance within the download stage
- **AND** switching source SHALL reset that attempt's byte count; full download SHALL not mean installation has completed

#### Scenario: Completion semantics remain unchanged

- **WHEN** installation succeeds or fails
- **THEN** the installed package state schema SHALL remain unchanged and final success/failure user feedback SHALL remain available

### Requirement: Content requests SHALL have bounded fallback

Feed reads SHALL have a 15-second total deadline. Each ZIP candidate SHALL have a 15-second header deadline, 30-second inactivity deadline and 120-second total deadline. Timeout SHALL stop the attempt and permit sequential fallback.

#### Scenario: Concurrent checks for the same subscription

- **WHEN** checks overlap for the same channel and ordered source configuration
- **THEN** they SHALL share the in-flight feed resolution, including fallback and backoff, and release it after success or failure so a subsequent check reads again

#### Scenario: The primary feed is rate-limited

- **WHEN** the primary feed returns HTTP 429 and a fallback source is configured
- **THEN** the client SHALL proceed to the configured fallback without retrying the primary

#### Scenario: A feed is rate-limited without a remaining fallback

- **WHEN** the only official source or the last custom source returns HTTP 429
- **THEN** the client SHALL retry at most once within the remaining read deadline, honoring Retry-After seconds or HTTP date and otherwise waiting one second
- **AND** the client SHALL skip the retry if the delay consumes the remaining budget and preserve the HTTP status in failed source diagnostics

#### Scenario: Headers or body stall

- **WHEN** headers do not arrive or the body stops delivering bytes within the applicable deadline
- **THEN** the request SHALL be aborted, waiting SHALL settle and the next candidate SHALL be attempted

#### Scenario: Continuous slow transfer exceeds the total deadline

- **WHEN** bytes continue arriving but the attempt exceeds 120 seconds
- **THEN** the plugin SHALL abort that attempt and try the next source

#### Scenario: Explicit release assets are selected

- **WHEN** the feed declares explicit download URLs
- **THEN** the installer SHALL try those URLs once each and SHALL NOT append feed-relative ZIP URLs

#### Scenario: Relative-only feed is selected

- **WHEN** the feed provides only a relative artifact path
- **THEN** the installer SHALL resolve it against configured feed roots and verify every candidate against the selected feed

### Requirement: Download failures SHALL remain observable

The installer SHALL preserve structured per-source download failures and previous installed content. UI terminal feedback SHALL survive late status refreshes and restore usable controls.

#### Scenario: All candidates fail

- **WHEN** every download candidate fails
- **THEN** the result SHALL identify each attempted source and its error category, including HTTP status when available, and retain the previous installation

#### Scenario: Status refresh resolves after failure

- **WHEN** a failed installation is followed by an older asynchronous status response
- **THEN** the failure feedback SHALL remain visible and checks/retry controls SHALL recover

#### Scenario: UI install action throws

- **WHEN** installation unexpectedly rejects
- **THEN** the UI SHALL show failure feedback and release its busy state

### Requirement: Official content packaging SHALL collect repository-owned Tag Regulator skill files
The official content package builder MUST collect the repository-owned `skills_builtin/tag-regulator` directory as skill id `tag-regulator` without depending on Git submodule initialization or changing the installed package layout.

#### Scenario: Official content package is assembled
- **WHEN** tracked builtin workflows and skills are collected for packaging
- **THEN** the package SHALL contain the Tag Regulator `SKILL.md`, references, scripts, schemas, and runner metadata at the existing skill path
- **AND** Tag Regulator SHALL NOT be added to the independently published public skill list

### Requirement: Official content installation SHALL not own reserved Host Bridge Skills

The seven Host Bridge Skill IDs resolved from the surface manifest SHALL be owned exclusively by the plugin bundle. Installing, upgrading, rolling back, removing, or failing to install an official Content Package SHALL not create, replace, remove, or select those Skills.

#### Scenario: Official content root is replaced

- **WHEN** a Content Package installation transaction replaces the official content root
- **THEN** the plugin-owned Host Bridge Skill root and its selected registry entries remain unchanged

#### Scenario: Content Package is absent

- **WHEN** no official Content Package has been installed
- **THEN** the validated plugin-bundled Host Bridge Skills remain available to plugin consumers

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

