# Tasks

## 1. 确认候选平台

- [x] 1.1 核对 Gitee、GitCode、AtomGit 的免费限制、接口、权限和下载后端。记录测试仓授权、样本与逐项结果，不接触生产发布。见[核查记录](research.md)，未公开的额度与实际写入权限待 1.2 验证。
- [x] 1.2 在已授权的测试仓自动上传样本，匿名下载 feed、ZIP、checksum 并校验。为每个平台保留重定向、耗时与失败证据。
  - GitCode 与 Gitee 均完成[传输与订阅更新验证](research.md)，插件安装与切换另见 4.2。

## 2. 自动同步内容

- [x] 2.1 扩展 tests/tooling/165-content-package-release-scripts.test.ts，覆盖选定频道、首次补齐、未验证地址、成功失败成功、共享输入损坏、冲突资产与过期重试。
- [x] 2.2 在 scripts/content-package/ 统一官方源清单、频道发布序号与 v1 元数据。复用 scripts/sync-gitee-publication.ts 的 content-only 校验，按实测实现候选平台适配，默认关闭未验收源。
- [x] 2.3 在 publish-content-feed.yml 接入资产分发、匿名回读、订阅推进、逐源报告和同发布补同步，验证权限隔离、部分失败退出码及旧客户端兼容。

## 3. 插件订阅

- [x] 3.1 扩展 tests/tooling/164-content-package-subscription.test.ts，覆盖主源快速成功、15 秒总预算、旧镜像、同序号冲突、官方回滚、自定义地址、下载失败切换与原安装保留。
- [x] 3.2 从清单生成 addon/prefs.js 相关默认值和随包基线，核对 src/utils/prefs.ts，保留用户显式配置。按项目持久化规则保存每频道已知发布。
- [x] 3.3 更新 contentPackageSubscription.ts 的选源、下载顺序与诊断，复用现有安装事务和进度显示，补齐受影响的本地化文案。

## 4. 验收与接入

- [x] 4.1 运行上述两个定向测试及受影响的类型、lint 检查。用隔离仓模拟单频道发布、镜像中断、补同步和回滚。
- [x] 4.2 分平台执行大陆无代理且 GitHub 被阻断的隔离安装和升级，记录实际网络、摘要与安装回执。未通过平台保持关闭，独立来源不足两路时报告缺口。
- [x] 4.3 更新发布文档与协调器说明，列明凭据范围、接入与撤下、补同步、紧急回滚、首次迁移和旧插件影响。生产启用须另行获准。
- [x] 4.4 运行 openspec validate add-content-package-mirrors --strict，核对验收记录和未解决问题。
