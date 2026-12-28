# Zotero Agents 0.10.0 Linux 交接

2026-12-28（北京时间）。发布已暂停。**先核对候选身份和订阅下载，再继续验收。** 未打 `v0.10.0` 标签，未发布插件，未推送 GitHub main。未经新的明确安排，不再跑完整测试，也不要用推 main 或打标签的方式触发整套 CI。

## 分支与候选

| 对象 | 交接时状态 |
| --- | --- |
| `origin/dev` | 从 `d28c3406f` 快进到本地 main，随后仅追加这份交接文档 |
| 本地 Windows main、`origin/release/v0.10.0` | `5e17d4eaf25fed752bef4f44e48cbf343ff5eb62`，0.10.0、生产模式、12 槽、工作区干净 |
| `origin/main` | `a29554d885a284a3e6a8d0a8a94859984db34a1c`，比候选少 3 个提交 |
| 候选 XPI SHA-256 | `b1ea561bd0265032d9aff52322aee9e6047b9e796fe3f7cea9717cdc78c3d22d` |
| 升级基线 | 0.9.0，源码 `9218f30899e47d6e9b852dec978be81b1f802c2f`，XPI SHA-256 为 `e9d47756ddde97f1ab9b89b14367864043ef01843d39724861baf2b506178a7b` |

在 Linux 上从 dev 读取本文。验收用独立干净工作树固定到上表候选，文档提交本身不作为候选。保留本地分支和未提交内容。修改源码或重新打包均需重新核对候选身份，同一源码重打包也可能得到不同字节。不要混用此前 `b4be7a3fd`、`815f70269` 的回执或普通 `.scaffold/build` 产物。

## 把验收包带到 Linux

Windows 仓库的 `.scaffold/pi-acceptance/5e17d4eaf/` 内有 `linux-acceptance-5e17d4eaf.zip`，包含正式候选、历史夹具、基线说明、包体测量和验收说明。**该目录不随 Git 同步**。从 Windows 单独复制 ZIP，另保留该目录的 `summary.json`、`summary.md`、`evidence.json`、`receipts/` 与对应日志供最终合并，不要公开原始诊断、凭据或用户数据。ZIP SHA-256 为 `7c200b324afe785fe68fff058ea89e1401a957624a003939866ba417bad0cd08`。

在已有 Linux 仓库根目录设置 `ZIP` 为该压缩包绝对路径，确认工作树目的目录不存在。以下命令只准备隔离副本和核对身份。

```bash
set -eu
test -f "$ZIP"
git fetch origin refs/heads/release/v0.10.0:refs/remotes/origin/release/v0.10.0
sha=5e17d4eaf25fed752bef4f44e48cbf343ff5eb62
test "$(git rev-parse origin/release/v0.10.0)" = "$sha"
git worktree add --detach ../za-0100-accept "$sha"
cd ../za-0100-accept
git submodule update --init --checkout -- skills_builtin/literature-analysis skills_builtin/literature-explainer skills_builtin/literature-translator
test -z "$(git status --porcelain)"
echo "7c200b324afe785fe68fff058ea89e1401a957624a003939866ba417bad0cd08  $ZIP" | sha256sum -c -
base="$PWD/.scaffold/pi-acceptance/5e17d4eaf"
mkdir -p "$base"
unzip -n "$ZIP" -d "$base"
echo "b1ea561bd0265032d9aff52322aee9e6047b9e796fe3f7cea9717cdc78c3d22d  $base/zotero-agents.xpi" | sha256sum -c -
echo "e9d47756ddde97f1ab9b89b14367864043ef01843d39724861baf2b506178a7b  $base/baseline-v0.9.0.xpi" | sha256sum -c -
```

按仓库规则确认 Node 工具链和依赖可用，独立工作树不会继承 node_modules。按包内 `验收说明.md` 准备 candidate 目录与 compatibility worker。Linux 主机版本以 [兼容矩阵](../tests/zotero/compatibility-matrix.json) 为准，7.0.32、9.0.6、10.0.1。仓库外常用的 10.0.2 不替代矩阵版本。不要改真实 Zotero profile。

## 当前最先排查的故障

正式安装测试在 `tests/zotero/compatibility/xpi/suite.test.ts` 调用 `installContentPackageFromFeed`，失败时只抛出简化错误码。先在 Linux 对照 shell 与隔离宿主对同一 feed 的访问，核查 TLS、代理、响应类型、超时和重定向终点。检查 `src/modules/workflow/catalog/contentPackageSubscription.ts` 返回的 `failures` 与 `downloadFailures`，避免记录敏感 URL。尚未证明根因为网络或插件。不要去掉内容校验或跳过安装。

验收目标是 stable 0.8.11。隔离 worker 的 `ZOTERO_TEST_CONTENT_FEED_COMMIT=20bd0235fde46e350131b90dc98b96112dbf13b7` 把主备订阅都固定在同一个 GitHub 提交。两者去重后仅访问一条路径。该测试不证明国内镜像可达。

```bash
export ZOTERO_TEST_CONTENT_CHANNEL=stable ZOTERO_TEST_CONTENT_VERSION=0.8.11
export ZOTERO_TEST_CONTENT_FEED_COMMIT=20bd0235fde46e350131b90dc98b96112dbf13b7
curl -fsSL --max-time 15 "https://raw.githubusercontent.com/leike0813/zotero-agents-workflows/$ZOTERO_TEST_CONTENT_FEED_COMMIT/stable/feed.json" |
  node -e 'const p=JSON.parse(require("fs").readFileSync(0,"utf8")).packages[0]; console.log(p.version,p.artifact.sha256)'
# 仅运行 XPI 安装与升级专项，确认通过后逐个切换到 9、7
npm run test:zotero:compatibility:run -- --gate=main --target=zotero-10-linux-x64 \
  --mode=xpi-smoke --suite=full --build-root="$base/candidate" \
  --previous-xpi "$base/baseline-v0.9.0.xpi"
```

stable ZIP 预期 SHA-256 为 `1ac06bdf1862eb10861a7791db76f5ed77fb0a09b2c1bb05c1fec9f7667dd6c4`。分开验证 feed、ZIP 和 .sha256。宿主串行执行，按运行 ID 保留原始失败与重试回执。定向 E2E 必须另设 `ZOTERO_TEST_GREP`，单独 `--families=PI` 不能限制全部套件。

## Windows 结果与发布门禁

- 10 项构建预检、`npm run lint:check`、`npm run build`、帮助文档、兼容性计划与 Pi 对照测量均通过。Pi 增量 raw 6,177,723、gzip 968,196、XPI 975,011 字节，未超限。
- 镜像开发期间三组定向测试 94 通过。当前提交的 Workspace identity 128 通过，Pi 安全、持久化与故障测试 144 通过。
- Windows 正式 XPI 安装与升级尝试见下表。回执在 Windows 的 `~/zc/<运行 ID>/receipt.json`，日志在该次运行子目录的 `diagnostics/runner.stdout.log`。

| Windows 宿主 | 运行 ID | XPI 安装与升级 |
| --- | --- | --- |
| Zotero 10 | `zotero-10-windows-x64-b4d4605d` | 失败，`content_install:feed_unavailable` |
| Zotero 9 | `zotero-9-windows-x64-e3e52a13` | 失败，`content_install:feed_unavailable` |
| Zotero 7 | `zotero-7-windows-x64-a5d9b512` | 通过 |

三次运行源码均干净，清理均完成。可用 7 的成功日志与 9、10 对比，尚不能据此判定版本差异是原因。C20 共 54 项必需证据，7 项通过、4 项失败、43 项缺失，`accepted=false`。协调器仍报告 `pi_acceptance_required`、`test_node_full_required` 和 `main_not_synced_origin`。

- 原 `npm test` 卡住问题已在 `d28c3406f` 等提交处理。完整诊断留在 Windows `artifacts/test-diagnostics/npm-test/2026-12-28T06-26-30-350Z-16448`。用户曾接受当轮结果与失败分片复测（600 通过、1 pending）作为当轮本地证据。它不能冒充当前 SHA 的完整 Node 或矩阵验收。
- [Pi 验收说明](../docs/dev/pi-runtime-acceptance.md)和 [C20 聚合器](../scripts/check-pi-runtime-acceptance.ts)是验收依据。仍需逐项处理 Windows/Linux 宿主行为、目录、旧开发样本清理、容量和性能、Windows stdio、8 项真实服务人工回执等。完整测试受用户暂停指令限制，缺少同候选证据时保持阻塞。不要用定向通过替代全套或手写通过状态。
- 配套发布已完成。Synthesis 为 `ssrs-a63a1696c99936bd7f87`，Host Bridge stable 为 `hbrs-d1fb7b09e2a753c3d04d2a2e`，stable/beta 内容包为 0.8.11。相关 GitHub Actions 运行号为 52252604405、52259770519、52263965978。仅历史 0.9.0 夹具获准按原提交打包。
- 镜像清单 `enabledContentMirrors` 为空。归档清单虽已勾选 4.2，但[核查记录](../openspec/changes/archive/2026-12-28-add-content-package-mirrors/research.md)只有合成包和接口演练，缺少大陆无代理且 GitHub 被阻断时真实安装、升级的证据。GitCode 曾限流，Gitee 有缓存延迟。按[镜像运维文档](../docs/dev/content-package-mirrors.md)单独完成验收和授权后才能启用，勿直接发布到生产镜像。

最终按 `npm run check:pi-runtime-acceptance` 聚合匹配的材料。发布协调器要求 main、干净工作区、候选提交和摘要一致。待具备条件后在 main 运行 `npm exec -- tsx scripts/release-coordinator-gate.ts --target v0.10.0 --pi-acceptance <summary.json> --pi-xpi <候选路径>`，只传真实通过的证据。不要将 dev 的文档提交误当作验收提交。当前不得打标签或重发已完成的配套组件。
