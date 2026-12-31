# native-artifact-lifecycle Specification

## Purpose

为插件的可重建原生程序规定存储、验证与恢复规则，让开发者能够反复安装本地 XPI 并保持源码仓库可长期维护。

## Requirements

### Requirement: Verified native inputs
The build SHALL restore missing native executables from verified assets and preserve existing freshness checks.

#### Scenario: Clean checkout
- **WHEN** binaries are absent and a matching archive exists
- **THEN** restore the expected executables and verify their identities before packaging

#### Scenario: Corrupt archive
- **WHEN** an executable digest differs
- **THEN** reject it and preserve existing valid inputs

### Requirement: Bounded development storage
Development builds SHALL use local or expiring artifact storage. Published assets SHALL remain retrievable independent of candidate expiry.

#### Scenario: Intermediate binary
- **WHEN** a commit adds a managed binary and a later commit removes it
- **THEN** the range check rejects the introduction

### Requirement: Isolated history rehearsal
The rehearsal SHALL leave all live refs unchanged.

#### Scenario: Published plugin
- **WHEN** rewriting a release ancestor
- **THEN** retain the release tree and record the commit mapping
