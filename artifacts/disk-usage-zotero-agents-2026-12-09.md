# zotero-agents 磁盘占用分析

- 生成时间：2026-12-09
- 主工作树：`/home/joshua/Workspace/Code/JavaScript/zotero-agents`（分支 `dev`，HEAD `99fd02e31`，2026-12-01）
- 统计口径：`du -x -B1` 的块占用，只统计同一文件系统内；未执行任何删除或清理操作。

## 总览

| 占用 | 路径 | 说明 |
|---|---|---|
| 47.02 GiB | `/home/joshua/Workspace/Code/JavaScript/zotero-agents` | 主工作树 |
| 6.94 GiB | `/home/joshua/Git/JavaScript/zotero-agents.git` | Git 公共对象库，被所有工作树共享 |
| 53.33 GiB | `/home/joshua/Workspace/Code/JavaScript/.orca/worktrees/zotero-agents` | 5 个 Orca 工作树 |
| 67.80 GiB | `/home/joshua/Workspace/Artifact/Zotero-Skills` | 测试数据与 E2E 产物 |
| 4.98 GiB | `/home/.disk-tmp/synthesis-sidecar-prebuilds-bluv4t` | synthesis-sidecar 预构建临时副本 |
| **180.07 GiB** | 合计 | du 口径，共享 extent 可能使实际可回收量偏小 |

相邻目录 `/home/joshua/Workspace/Code/JavaScript/Zotero-Skills` 另有 0.73 GiB，主要是 `node_modules`，未计入上表。

## 主工作树（47.02 GiB）

| 占用 | 路径 | 内容 |
|---|---|---|
| 22.19 GiB | `.scaffold` | 预构建与测试暂存 |
| 20.99 GiB | `rust` | Rust 构建目录 |
| 1.59 GiB | `site` | 构建站点 |
| 0.58 GiB | `.codegraph` | 代码索引缓存 |
| 0.46 GiB | `artifacts` | 本报告所在目录 |
| 0.32 GiB | `node_modules` | |
| 0.15 GiB | `references` | |
| 0.14 GiB | `addon` | |
| 0.12 GiB | `tests` | |
| 0.11 GiB | `.opencode` | |
| 0.10 GiB | `.ua` | |

`.scaffold` 明细：

| 占用 | 路径 |
|---|---|
| 20.10 GiB | `synthesis-sidecar-prebuild-results` |
| 1.10 GiB | `test` |
| 0.70 GiB | `host-bridge-cli-prebuilds-sync` |
| 0.20 GiB | `build` |

`rust` 明细：

| 占用 | 路径 |
|---|---|
| 15.56 GiB | `synthesis-sidecar/target` |
| 5.34 GiB | `zotero-bridge/target` |
| 0.10 GiB | `acp-ws-bridge` |

主工作树中构建产物与索引缓存合计约 45.35 GiB（`.scaffold` + `rust` + `site` + `.codegraph`），占 96.4%。

## Git 公共对象库（6.94 GiB）

`.git` 文件指向 `../../../../Git/JavaScript/zotero-agents.git`，对象库被主工作树与全部 Orca 工作树共享，不能按工作树重复计算。`git worktree list` 中还存在一个可修剪条目：

```
/tmp/zotero-test-profile-baseline-c017caf6  c017caf6f (detached HEAD) prunable
```

可用 `git worktree prune` 清理其元数据；该路径本身不占当前统计空间。

## Orca 工作树（53.33 GiB）

| 占用 | 工作树 | 未提交变更 | 主要占用 |
|---|---|---|---|
| 22.96 GiB | `dev-agent-harness` | 0 | `.scaffold` 12.85、`rust` 8.13、`node_modules` 0.76 |
| 21.28 GiB | `dev` | 32 项 | `rust` 13.96、`.scaffold` 5.98、`node_modules` 0.32 |
| 4.26 GiB | `dev-workflows` | 0 | `cli` 1.56、`native` 1.49、`node_modules` 0.32 |
| 2.74 GiB | `dev-host-bridge` | 0 | `cli` 1.57、`node_modules` 0.29 |
| 2.10 GiB | `dev-assistant-ui` | 0 | `cli` 0.77、`node_modules` 0.32 |

其中 `dev` 是唯一有未提交改动的工作树（32 项），删除或修剪前必须先确认改动已提交或转移。

## 测试数据与 E2E 产物（67.80 GiB）

| 占用 | 路径 | 说明 |
|---|---|---|
| 40.84 GiB | `workflow-e2e/2026-10-26` | 单日 E2E 快照，含至少 7 个 3.3–3.5 GiB 的 `capture-*` 目录 |
| 6.85 GiB | `Zotero_data_migrate` | 迁移数据副本，`zotero-agents` 子目录 6.33 GiB |
| 6.60 GiB | `Zotero_data_2` | 数据副本 |
| 6.60 GiB | `Zotero_data-bak` | 数据备份 |
| 5.79 GiB | `Zotero_data` | 当前数据，`zotero-agents` 子目录 5.26 GiB |
| 1.00 GiB | `zotero-hosts` | |

四份 Zotero 数据目录合计 25.84 GiB，其中三份是副本或备份。

## 可回收候选（按收益排序）

1. `workflow-e2e/2026-10-26`：40.84 GiB，已过时一个多月的 E2E 产物。
2. `.scaffold` 预构建结果：主工作树 20.10 GiB，`dev-agent-harness` 12.85 GiB，`dev` 5.98 GiB。
3. Rust `target`：主工作树 20.90 GiB，`dev` 13.96 GiB，`dev-agent-harness` 8.13 GiB。
4. Zotero 数据副本：`Zotero_data_migrate`、`Zotero_data_2`、`Zotero_data-bak` 共 20.05 GiB。
5. 已完成使命的工作树：`dev-agent-harness`、`dev-workflows`、`dev-host-bridge`、`dev-assistant-ui` 当前无未提交改动，确认分支已推送后可整体移除。
6. `.codegraph` 索引缓存合计约 1.8 GiB，可重新生成。
7. `/home/.disk-tmp/synthesis-sidecar-prebuilds-bluv4t` 4.98 GiB，12 月 2 日的临时预构建副本。

## 注意事项

- du 统计的是文件块占用。btrfs 的 reflink、快照和跨目录硬链接可能使文件共享 extent，实际释放量可能小于各项之和。
- 多个工作树是同一仓库的检出，源码文件可能通过 reflink 共享；构建产物和 `node_modules` 通常不共享，是主要真实占用。
- `git worktree remove` 只删除工作树，不影响公共对象库；公共对象库需 `git gc` 才能回收不可达对象。
- 本报告只做分析与建议，未删除任何文件。
