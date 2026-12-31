# 原生构建产物

## 本地构建

首次检出或在不同机器之间切换时，先安装项目已锁定的开发依赖并初始化内置 Skill 子模块。在仓库根目录执行以下命令。

```sh
node --import tsx scripts/restore-native.ts
npm run check:host-bridge-cli-prebuild-freshness
npm run check:stdio-bridge-freshness
npm run check:synthesis-sidecar-runtime-freshness
```

恢复脚本只补缺失文件。已有本地 XPI 时，在命令末尾传入路径即可离线恢复。在线模式使用已认证的 GitHub CLI，优先下载当前版本的正式 XPI，版本尚未发布时尝试最近的正式 XPI。某组字节不匹配时，按该组件身份下载 `native-<摘要>` Release 的 `native.zip`。安装前以仓库中记录的 SHA-256 验证每个文件。已有文件过期时先保留本地工作，按组件预构建流程同步。不要为通过校验而修改摘要。

继续按 [构建预检](../../.agents/skills/zotero-agents-build-preflight/SKILL.md) 完成内容包及共享生成物检查。通过后执行 `npm run build`，可以反复将 `.scaffold/build/zotero-agents.xpi` 手动安装到正常启动的 Zotero。复用已恢复的本地程序无需联网。仅恢复不证明源码指纹有效。

## 保存范围

| 数据 | 位置 | 生命周期 |
| --- | --- | --- |
| 构建输入、校验和、版本、许可证、清单、回执 | 源码分支 | 跟随提交 |
| 预构建清单和运行身份 | 组件预构建分支 | 按 Git 提交精确定位 |
| 插件的 15 个可执行文件 | 本地 addon/bin | 可重建，Git 忽略 |
| 各平台中间包 | Actions artifacts | 14 天 |
| 七平台候选、结果和候选符号 | 精确运行的 native-摘要 产物及结果 | 30 天 |
| 正式原生包、已验证归档与 Sidecar 符号 | GitHub 组件 Release | 长期保留 |
| 正式插件 XPI 和更新清单 | 插件 Release | 长期保留 |

预构建结果绑定仓库、工作流运行、源提交、预构建提交和集合摘要。Host Bridge 的 `runs/<aggregate>` 指向对应候选运行，使用结果文件时必须与其中的 run ID 一致。Sidecar 使用结果中的 run ID。恢复后按清单验证七个归档并继续原有事务性安装。候选过期时只接受相同摘要的已发布归档。未发布且已过期时重新授权构建，不能把不同运行的结果拼到旧回执中。

正式组件 workflow 用 `scripts/publish-native-assets.sh` 保留原始分平台归档和经验证的可执行文件 ZIP。组件 Release 标为预发布，避免改变正式插件的 Latest。重复执行时逐文件下载比较，不覆盖同名资产。Windows stdio 变更在 Windows 上执行 `npm run prebuild:stdio-bridge`，核对三件套后保留构建记录和校验和。首次依赖新 stdio 的跨平台构建前，在获得单独发布授权后，从已推送的对应源码和已验证的本地二进制执行下面的命令。需要 Bash、GNU coreutils、zip 和已认证的 gh。

```bash
npm run check:stdio-bridge-freshness &&
GITHUB_SHA="$(git rev-parse HEAD)" bash scripts/publish-native-assets.sh stdio "$(cut -d' ' -f1 addon/bin/win32-x64/zotero-stdio-bridge.exe.sha256)"
```

## 提交与恢复

`node scripts/check-native-git.mjs` 检查索引。推送前执行 `node scripts/check-native-git.mjs origin/main HEAD`，按实际基准分支替换 origin/main。检查涵盖中间提交、合并及重命名目标。GitHub 的 Native artifact policy 在 main 和 dev 系列推送及 PR 上执行。CI 发现违规时对象可能已经推送，提交前检查才可避免上传。

工作树第一次应用取消跟踪的变更时，先备份本地改动和需要保留的二进制，再更新并恢复。跨越仍跟踪这些路径的旧版本时，建议使用独立工作树。

历史迁移需另行授权。先冻结写入，备份三仓所有分支、标签、发布附件、候选、符号与本地独有引用，在空库中验证恢复。预构建旧提交和发布证据需要保留原始档案及新旧 SHA 映射。先补齐仍在用的正式资产并验证可恢复，再切换各分支。已签名提交、受保护引用、旧 PR、自动发布触发器、旧克隆和本地工作树须分别处理。托管平台回收空间前，以服务端重新计量为准。
