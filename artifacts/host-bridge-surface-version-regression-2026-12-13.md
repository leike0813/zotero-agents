# Host Bridge 语义面版本回滚调查

日期：2026-12-13
范围：`dev` @ `6ff522965`，只读核对，未修改任何文件、未发布、未预构建。

## 1. 现状结论

三个 agent-facing 发布面当前为：

| 面 | 面 ID | 工作区版本 | 已发布（stable） | 工作区内容 digest | 已发布 digest | 判定 |
|---|---|---|---|---|---|---|
| minimum-core | `zotero-bridge-cli` | 0.5.3 | 0.5.3 @ `274f3852` | `da297430…c2ee36` | `da297430…c2ee36` | 一致 |
| generic-agent | `zotero-library-agent` | 0.5.3 | 0.5.3 @ `ab2b3a71` | `a3463894…56189` | `b6db48e4…54bee` | 已漂移 |
| hosted-agent (Hermes) | `zotero-librarian` | 0.5.3 | 0.5.3 @ `7273b1dd` | `1320d9a9…4dbe8` | `09823439…3108b1` | 已漂移 |

- stable 发布集 `hbrs-4941ab67…`（源 `ad5dfb62`）receipt 为 `complete`，三个可变指针（`host-bridge/zotero-bridge-cli-bundle`、`library-agent-bundle@main`、`zotero-librarian-profile@main`）均指向 receipt 记录的 commit，线上发布态内部自洽。
- dev 通道从未发布：不存在 `releases/host-bridge/dev/`，远端无 `host-bridge/*-dev` 指针、无 `*-bundle/dev`，无 `*-profile/dev`。
- `releases/host-bridge/release-set.json` 为 `hbrs-4fb7e8be…`，但 `npm run check:host-bridge-surface` 在 release-set 渲染处失败（源 commit 停在 `60a6358a`，而 HEAD 已推进；`--content-only` 通过）。

## 2. 版本回滚的真实位置

用户预期是“dev 的语义面版本应对齐 main 正式版”。核对结果：**merge 没有回滚；回滚发生在 12-09 的 `9905cc75e`，且该提交伴随 CLI 基线重编号，造成“stable 编号配 dev 内容”的错位。**

| 提交 | 时间（+0800） | surfaces.json patch | `versions.json` | `cli-release.json` | 谱系 |
|---|---|---|---|---|---|
| `cbf1356c5` | 2026-09-09 | 4/5/5 | — | — | 双方祖先 |
| `6bdf6f2f8` | 2026-12-09 21:47:31 | **4/5/5** | 0.5.1 / 0.5.2-dev.7 | 0.5.2-dev.7 | dev 独有 |
| `9905cc75e` | 2026-12-09 21:47:31 | **3/3/3** | **0.5.2** / 0.5.2-dev.7 | **0.5.2** | dev 独有 |
| `e721cebed` | 2026-12-09 22:13:13 | 3/3/3 | 0.5.2 | 0.5.2 | main（stable prepare） |
| `ad5dfb62` | 2026-12-09 22:29:05 | 3/3/3 | 0.5.2 | 0.5.2 | main（发布候选） |
| `45f6d287d` | 2026-12-12 | **4/5/5** | 0.5.2 / 0.5.2-dev.7 | 0.5.2-dev.7 | dev 线 tip |
| `6ff522965` | 2026-12-12 | **3/3/3** | 0.5.2 | 0.5.2 | merge 结果 |

关键事实：

1. `9905cc75e`（`chore(host-bridge): lock stable CLI 0.5.2 for prebuild [skip ci]`）只改 5 个文件：`contracts/host-bridge/surfaces.json`、`releases/host-bridge/versions.json`、`releases/host-bridge/cli-release.json`、`rust/zotero-bridge/Cargo.toml`、`Cargo.lock`。**未改任何 `skills_src/`、`profiles_src/` 内容。**
2. 它把 `versions.json.version` 从 `0.5.1` 推到 `0.5.2`，即 CLI 稳定基线整体前进一个 minor。main 稳定线从此在该基线上计算：`0.5.2` + patch 3/3/3 = `0.5.3`。
3. dev 线（`45f6d287d`）保留 `0.5.2-dev.7` 编号与 4/5/5 patch，但其内容就是 `6bdf6f2f8` 的 dev 内容。
4. `e721cebed` 表面是二进制与 runner 替换，实质是把 patch 归零到 3/3/3：它从 `versions.json` 的 `0.5.1` 出发走 `--write` prepare，旧版本行落在**不同 minor 线**上，按 `sameLine ? patch(old) + bump : 0` 与 `dev → none` 规则得 0，于是产生 `0.5.2` 的 3/3/3 而非 4/5/5。此后 `d14d26c80` 等提交无 surfaces.json 改动；`9905cc75e..6bdf6f2f8` 区间为空，dev 侧无从归属。
5. merge `6ff522965` 的两侧：dev 侧 `45f6d287d` = 4/5/5 + dev.7，main 侧 `d537aa43c` = 3/3/3 + 0.5.2。合并结果取 main 侧的 3/3/3 与 `manifest.json`，这不是“把正式版号带进 dev”的独立决策，而是先有 9905 的错误，merge 只是把它显影。

## 3. 错位因果

```mermaid
flowchart LR
  A["cbf1356c5<br/>CLI 0.5.1, patches 4/5/5"] --> B["6bdf6f2f8 dev<br/>0.5.2-dev.7, patches 4/5/5"]
  B --> C["9905cc75e<br/>patches 4/5/5 → 3/3/3<br/>versions 0.5.1 → 0.5.2<br/>源码未动"]
  C --> D["main: e721cebed prepare<br/>3/3/3 解读为 0.5.3"]
  D --> E["ad5dfb62 发布<br/>hbrs-4941ab67 complete"]
  B --> F["dev line tip 45f6d287d<br/>仍 0.5.2-dev.7 + 4/5/5"]
  E --> G["merge 6ff522965<br/>采用 main 侧 manifest 与 3/3/3"]
  F --> G
  G --> H["dev HEAD<br/>编号 0.5.3 / 0.5.2<br/>内容 = dev 源码"]
```

结论：错位不是 merge 引入的，而是 `9905cc75e` 把 dev 的 patch 基线连同 CLI 版本一起重写。算法本身无缺陷——按输入（0.5.2 基线 + patch 0）它正确地得到 0.5.2/0.5.3；问题在于输入：一份未反映 dev 发布历史的 patch 值。

## 4. 为什么“dev 对齐 main”不成立

- stable 的 `0.5.3` 是 `0.5.2` 基线 + patch 3，且 digest `b6db48e4…`（= 已发布的 `bundle-v0.5.5-dev.1` 内容）。stable 的编号与内容在各自线内配对正确。
- dev 工作区内容的实际 patch 语义应是 4/5/5，对应 `0.5.2-dev.7` 前缀；把编号改成 `0.5.3` 而不动内容，只产生“stable 号 + dev 内容”的组合，除非把 dev 的 patch 也重算到同一 minor 线（0.5.3-dev.N），否则下次 dev prepare 的 `previous`（`0.5.2-dev.7`）与当前文件不一致。
- 因此“对齐 main 正式版号”只能在**同步把 dev 内容编号推进到新 minor 线**时成立；单纯保留 3/3/3 会持续把 dev 内容伪装成 stable 0.5.3。

## 5. 其他已确认事实

- `npm run check:host-bridge-doc-sync`：exit 0，无硬失败、无重复检查失败；27 条 advisory 均为生成型 CLI 命令卡（240–349 行，阈值 350），属示例性内容，不构成语义约束，建议接受而非机械扩写。
- `6ff52296` 对 `cli-commands.v2.json` / `capabilities.v2.json` 的改动仅为 prettier 换行重排，`workflow-catalog.md` 无措辞差异（两侧 diff 为空），故无需语义重写。
- dev 通道 dry-run：`targetCliVersion 0.5.3-dev.0`，`surfaces {cliBundle:true, libraryAgent:false, librarianProfile:false}`，`prebuildRequired:true`。dev 发布以 CLI 预构建为前置。
- 工作区仅有未跟踪文件 `artifacts/disk-usage-zotero-agents-2026-12-09.md`，与本调查无关，未触碰。

## 6. 未验证项

- `9905cc75e` 的提交意图（是否刻意把 dev 标成 stable 编号）无法从提交信息判断。
- 未对远端已发布 bundle 做内容级比对，仅核对 digest 与 manifest 元数据。

## 7. 可选修复方向（未执行，需确认）

1. **保留 main 的 3/3/3 编号，同时把 dev 内容推进到新 minor 的 dev 编号**（如面板改为 `0.5.3-dev.0`，content digest 必然随之变化），使 dev 与 stable 在编号语义上分离且各自自洽。
2. **回到 dev 线 4/5/5 + `0.5.2-dev.7`**：撤销 `9905cc75e` 对 surfaces.json / versions.json 的改动，代价是 dev 与 main 表面编号不同线，且后续 stable 发布需重新计算。

任一方向都不应通过渲染 `releases/host-bridge/release-set.json` 来“修复”——该文件按 HEAD 生成，设备头移动即再次过期，不能作为 fresh 证据。
