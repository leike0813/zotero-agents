# 内容包备用源核查记录

2026-12-28，Windows，本机匿名 HTTPS GET。curl 使用 `-q --noproxy '*'`，未改变系统代理。未证明网络出口区域、运营商或 GitHub 屏蔽条件，结果不能替代大陆直连安装验收。未提供获准写入的隔离测试仓，当前会话未配置三平台命名的令牌环境变量。没有申请账户、上传附件、移动分支或修改生产服务。

## Gitee

[用量说明](https://help.gitee.com/account/usage-quota)与[发行版说明](https://help.gitee.com/repository/release/create)给出的普通仓库上限为单个附件 100 MB、仓库共 1 GB，发行版和其他仓库附件合并计费量。对[项目 Release 列表](https://gitee.com/api/v5/repos/leike0813/zotero-agents-workflows/releases?per_page=100)的 17 项逐个匿名读取 `/releases/{id}/attach_files`，共 77 个附件，175,217,038 字节，约 167.1 MiB。此数不含其他仓库附件，不能据此确定账户剩余额度。当前三个频道各约 5 MB，按此大小每 100 次 dev 发布约新增 500 MB，需监测配额。不得自动删除旧包。

[现有同步器](../../../scripts/sync-gitee-release.ts)使用 v5 Release 附件接口上传，另需内容仓标签和订阅分支写权限。[内容同步入口](../../../scripts/sync-gitee-publication.ts)支持 content-only。当前流程先同步指定版本资产、再推进整个 feed 分支，补齐长期落后镜像前须核对该分支引用的所有频道。写入权限仍待隔离仓实测。

对比 [GitHub stable](https://raw.githubusercontent.com/leike0813/zotero-agents-workflows/content-feed/stable/feed.json) 和 [Gitee stable](https://gitee.com/leike0813/zotero-agents-workflows/raw/content-feed/stable/feed.json)，同法读取 beta、dev。对每个 feed 的首包取 Gitee 镜像 URL 及同名 .sha256，跟随 HTTPS 重定向，核对完整字节数、SHA-256 和校验文件中的摘要。

| 频道 | Gitee 当前订阅及旧包 | 旧包 GET 时长 | GitHub 订阅指向的 Gitee 新包 | 新包及校验文件 |
|---|---|---:|---|---|
| stable | 0.7.4，7,582,070 字节 | 4.45 s | 0.8.11 | 均 404 |
| beta | 0.7.4，7,582,068 字节 | 4.83 s | 0.8.11 | 均 404 |
| dev | 0.8.10-dev.6，4,991,110 字节 | 3.59 s | 0.8.10-dev.48 | 均 404 |

旧包和校验文件均经两次跳转到 foruda.gitee.com，返回 200，核对通过。新包及校验文件均在 gitee.com 直接返回 404。优先验证已有 Gitee 路径的补同步，但当前不能启用。

## GitCode 与 AtomGit

[开放原子基金会公告](https://openatom.cn/journalism/detail/Q5U5ZPm9veBs)和[平台介绍](https://docs.atomgit.com/docs/help/home/aboutus/)说明两平台深度融合。[AtomGit 用量页面](https://docs.atomgit.com/docs/help/home/user_center/data_management/usage_and_storage/)没有给出普通公开仓 Release 附件的免费额度。不能用模型仓或 Git 仓配额代替。

两套 v5 文档均描述以授权身份取得指定 tag 和文件名的上传 URL，随后带返回的请求头 PUT。见 [GitCode 上传](https://docs.gitcode.com/docs/apis/get-api-v-5-repos-owner-repo-releases-tag-upload-url/)、[AtomGit 上传](https://docs.atomgit.com/en/docs/apis/get-api-v-5-repos-owner-repo-releases-tag-upload-url/)及[附件下载](https://docs.atomgit.com/docs/apis/get-api-v-5-repos-owner-repo-releases-attach-files-file-name-download/)。不得记录令牌、临时签名地址或把它们写进 feed。

抽样 [GitCode](https://api.gitcode.com/api/v5/repos/openeuler/ag-cli/releases) 和 [AtomGit](https://api.atomgit.com/api/v5/repos/openeuler/ag-cli/releases) 的 openeuler/ag-cli。两者 0.3-rc1 均指向 0382103494c8a24218dc3336a9ead318a8ec8a12，匿名 RAW README 可读。对两端返回的源码 ZIP 执行完整 GET，均跳转一次至 obs.cn-north-4.myhuaweicloud.com，200，76,823 字节，分别耗时 0.66 和 0.57 秒。源码归档和用户上传附件走不同接口，不能据此认定附件可用，也不能断言所有后端完全相同。暂按一条候选路径计。

[GitCode 发行版操作](https://docs.gitcode.com/docs/help/home/org_project/project_manage/release_management/release_operations)和[用量页面](https://docs.gitcode.com/docs/help/home/user_center/data_management/usage_and_storage)也未能确认普通公开仓附件免费总量。平台付费策略、实际写权限与匿名附件下载仍需测试仓验证。

## GitCode 隔离仓验证（2026-12-28 21:20，UTC+8）

用户提供了公开[测试仓](https://gitcode.com/leike0813/zotero-agents-workflows-test)和本机凭据。仅在该空仓初始化 main 说明文件，创建 [mirror-probe-v0.0.1 预发布](https://gitcode.com/leike0813/zotero-agents-workflows-test/releases/tag/mirror-probe-v0.0.1)，在 content-feed 分支写入 stable/feed.json。合成 ZIP 内只有随机数据，订阅要求插件版本至少 999.0.0。该样本仅用于传输测试。

通过 v5 API 获取上传地址后向 file.gitcode.com PUT 两个附件，均返回 200。匿名读取订阅后按其中的显式 URL 下载，ZIP 的字节数与 SHA-256 均匹配，校验文件内容与预期完全一致。重复同步检查发现同名附件各一份，复用已验证的原件，未覆盖。初始 feed 提交为 `86eec494e576a898060c91532da438bd17a126d3`，带原文件 blob SHA 更新至 `50391dfe6067244821950b10ae942193cd0cdc38`，同一 URL 首次回读即看到新增的最低版本字段。

| 匿名 GET | HTTP | 字节 | 跳转 | 最终域名 | 更新后耗时 |
|---|---|---:|---:|---|---:|
| [v5 Raw 订阅](https://api.gitcode.com/api/v5/repos/leike0813/zotero-agents-workflows-test/raw/stable/feed.json?ref=content-feed) | 200 | 902 | 0 | api.gitcode.com | 0.63 s |
| [ZIP](https://gitcode.com/leike0813/zotero-agents-workflows-test/releases/download/mirror-probe-v0.0.1/mirror-probe-0.0.1.zip) | 200 | 5,300,124 | 1 | file-cdn.gitcode.com | 0.51 s |
| [校验文件](https://gitcode.com/leike0813/zotero-agents-workflows-test/releases/download/mirror-probe-v0.0.1/mirror-probe-0.0.1.zip.sha256) | 200 | 89 | 1 | file-cdn.gitcode.com | 0.31 s |

ZIP SHA-256 为 `1d81a4b94084498d94dac6029b1c86b67d33117e8dc8fcb8186779687fda9af8`。首次公开下载耗时 2.30 秒。仅统计单次观测，不能当作稳定性指标。

该仓 raw.gitcode.com 的分支及提交地址均返回 403，gitcode.com 的网页 raw 路径返回 200 HTML。[v5 Raw API](https://docs.gitcode.com/docs/apis/get-api-v-5-repos-owner-repo-raw-path) 返回 application/octet-stream，正文是有效 JSON。客户端应按内容解析并验证协议，使用带 ref 参数的完整地址及明确的 Release 附件链接。未核实匿名 API 配额、最小写权限、国内网络出口与实际安装。

## Gitee 隔离仓验证（2026-12-28 21:24–21:27，UTC+8）

用户提供公开[同名测试仓](https://gitee.com/leike0813/zotero-agents-workflows-test)与本机凭据。核对仓库 ID 52437489 和账户后，在空仓初始化 main 说明文件，创建 mirror-probe-v0.0.1 预发布和 content-feed 分支。通过 v5 附件接口上传与 GitCode 相同的合成 ZIP 及校验文件，均返回 201。再次同步时发现同名附件各一份，沿用原件并重新匿名校验。

初次[订阅](https://gitee.com/leike0813/zotero-agents-workflows-test/raw/content-feed/stable/feed.json)提交为 `8b1c99ca287ac8ef2ac90cc5cc7a17763e510835`。提交 `02216958a692ed066fda47fcc8c65635e8ddc68c` 加入已验证的 GitCode 备用地址和显式最低插件版本。写入后第一次分支 GET 仍为旧版 860 字节。约 16 秒后，原地址和追加查询参数的请求均命中旧缓存，响应为 `Age: 38`、`Cache-Control: public, max-age=60`、`X-Cache: HIT`。同一时间[固定提交地址](https://gitee.com/leike0813/zotero-agents-workflows-test/raw/02216958a692ed066fda47fcc8c65635e8ddc68c/stable/feed.json)已返回新版 1,067 字节。随后原分支地址在写入后一分钟内也读到了更新。该观测不保证其它网络的缓存时间。

| 从新版订阅匿名读取 | HTTP | 字节 | 跳转 | 最终域名 | 耗时 |
|---|---|---:|---:|---|---:|
| 分支 feed | 200 | 1,067 | 1 | raw.giteeusercontent.com | 0.63 s |
| [Gitee ZIP](https://gitee.com/leike0813/zotero-agents-workflows-test/releases/download/mirror-probe-v0.0.1/mirror-probe-0.0.1.zip) | 200 | 5,300,124 | 2 | foruda.gitee.com | 4.00 s |
| Gitee 校验文件 | 200 | 89 | 2 | foruda.gitee.com | 0.56 s |
| GitCode ZIP | 200 | 5,300,124 | 1 | file-cdn.gitcode.com | 0.42 s |
| GitCode 校验文件 | 200 | 89 | 1 | file-cdn.gitcode.com | 0.28 s |

两个 ZIP 的 SHA-256 均与 GitCode 首测记录一致，两份校验文件均与预期逐字节匹配。测试使用临时命令分别读取两路，尚未验证插件自动切换。

## 双平台分发演练（2026-12-28 21:47–22:02，UTC+8）

沿用上述两个测试仓和同一随机 ZIP。为避免生产写入，GitHub 源资产响应及上次发布记录由本地提供，Gitee 和 GitCode 调用真实 v5 API，目标限定为 beta。该轮覆盖分发模块，未运行正式 Actions。

- 首次缺失时 Gitee 的文件接口返回 200 和空数组，标签接口返回 200 和 null。GitCode 创建发行版要求非空描述。适配后两端均可创建测试预发布并上传 ZIP 和校验文件。
- 模拟 Gitee 不可用，GitCode 独立收到序号 1 的订阅。恢复后两端公开 ZIP 与校验文件都匹配，订阅序号提升至 2。相同输入重跑仍为 2。用更新发布将版本从 0.0.2-probe.1 回滚至 0.0.1-probe.1，两端均为序号 3。通过认证的 Contents API 回读，两份 beta 完全一致，stable 仍为前述样本版本和更新时间。
- Gitee 分支公开回读成功。GitCode v5 Raw 匿名请求返回 HTTP 429，响应指出公共账户小时配额用尽，没有给出 Retry-After。分发如实返回未完成。认证接口可读取或附件可下载均不证明用户能匿名订阅。不得在插件内放置发布令牌。

22:10，GitCode 匿名 Raw 接口恢复到 HTTP 200。22:11，重新执行回滚发布的同一输入，序号保持 3。两个平台均复用附件，公开读取的 ZIP、校验文件与分支 feed 均通过，beta 数据一致，stable 文件没有变化。此前的 429 仍说明 GitCode 不宜作为唯一备用源。

## 本地检查

使用 Node 24 与 tsx 只运行 `164-content-package-subscription`、`165-content-package-release-scripts` 和 `content-mirror-api` 三个测试文件，合计 94 项通过。主项目及发布脚本单独类型检查通过，受影响文件 ESLint、Prettier 与 Git 空白检查通过。工作流 YAML 可解析，未执行生产 Actions。旧订阅客户端仍可按 v1 字段读取新订阅。

## 下一次验证

核对各平台账户显示的配额和令牌最小权限。用同一份可安装测试包验证断开 GitHub 后的首次安装、升级与失败保留。每个启用源均需独立证据，当前已通过全部条件的备用源为零。
