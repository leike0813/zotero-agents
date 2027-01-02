## 1. Implementation
- [x] 1.1 Pin the 11.0.1 source and extend installer, diagnostics and content compatibility
- [x] 1.2 Bind toolbar and sidebar docks to live views and isolate windows
- [x] 1.3 Preserve navigation, selection and singleton ownership
- [x] 1.4 Extend the host matrix and add real-host regression scenarios
- [x] 1.5 Update support documentation and run focused tests and type checks

## 2. Acceptance
- [x] 2.1 Verify build inputs and produce a current XPI
- [ ] 2.2 Validate installation, UI, Pi, ACP, Synthesis and legacy host behavior on Linux and Windows
- [ ] 2.3 Collect macOS smoke and E2E calibration receipts before gate promotion

## 2027-01-02 本地验证

- 起点为 `8d9b49615`。核对 Zotero 11.0.1 官方标签解引用后的提交 `68178eda54e771020b3159bd52a1cb27620ef285`。Linux、Windows 和 macOS 归档摘要见兼容矩阵。Linux 获取器通过缓存摘要、解压和安装版本检查。Windows 安装树在 Linux 核对，未在 Windows 启动。
- Node 定向回归 831 项通过，Windows sidecar 路径测试在 Linux 跳过。覆盖启动、工具栏、侧栏、跨窗口单例、导航、工作流、内容订阅、ACP 诊断和发布矩阵。复跑命令如下。

```zsh
node_modules/.bin/tsx node_modules/mocha/bin/mocha --require tests/setup/zotero-mock.ts --timeout 18000 --exit tests/zotero-host/{102*,130*,131*} tests/ui/01* tests/dashboard/64* tests/skillrunner/{94*,95*} tests/assistant/{138*,192*} tests/synthesis/125* tests/tooling/{164-content-package-subscription*,165-content-package-release*,168-release*,276-pi-runtime-acceptance*} tests/workflows/{48*,162*} tests/acp/{175*,176*,179*} --timeout 60000
```

- 四个 tsconfig 的 `tsc --noEmit`、改动源码的 ESLint、代码与配置的 Prettier、`git diff --check` 和 `openspec validate support-zotero-11 --strict` 通过。
- 预检中 Synthesis sidecar、Windows stdio bridge、Host Bridge 内容和文档、内置技能、canonical validators、工作流 manifest 均通过。Host Bridge CLI 0.5.2 发布指纹为 `bb038d8c…`，当前输入为 `b9d2899e…`。从上次发布锁定提交 `b9b3f0d46` 到本次开发起点，CLI 命令契约、surface schema 和两个 Rust 文件已有差异。此次兼容改动没有修改这些输入。需要走 CLI 身份准备和预构建流程。
- `npm run check:content-package-release -- --current-branch` 确认本地 dev 内容包的版本要求与线上 feed 不一致。需经授权递增 dev 版本并发布，再复验。未执行插件构建、发布、实机 E2E 和校准，变更保持开放。

## 2027-01-02 dev 构建与 Linux 验收

授权后发布 dev 内容包 `0.8.10-dev.49`（GitHub Actions 53221208364），回读通过。CLI 初次运行 53221181539 因 npm 10 缺少可选 peer `giget@3.3.2` 失败。补齐锁文件后，53221577041 产出七平台 CLI `0.5.3-dev.0`。锁文件变更也要求更新 Synthesis sidecar。运行 53225354977 的 macOS ARM64 两次因运行器不足取消，第三次成功，七平台集合已同步。预构建提交为 `f3a092250beffcddb9e5b6f76828976469d92ec7`，独立验证 53221552933 为 eligible。使用 `481249dbb` 或后续提交，前一个提交尚缺配套清单和 Windows 文件。

实机发现旧计时器在 Gecko 153 不可用，改用 `ChromeUtils.now()` 并保留旧版回退。工作流设置页未完成 iframe 初始化，移除两处本地 HTML 对话框的 content 类型后通过。模拟服务按已声明的执行工具领取和提交工作流。侧栏打开时按需挂载已加载视图。双库切换由已安装插件测试驱动，验证往返后仍使用同一文档、第二个视图只有一个工具栏入口。

`npm run build`、帮助文档与包内 sidecar 检查通过。Linux x64 使用同一个开发 XPI，SHA-256 为 `93804faf6fd3f4b4c02e62f14628867c8dbb94afebb6d708e11b9d223f50951e`。以下均为开发工作树的新装与 Pi 测试，未传入升级基线。

| 宿主 | 本地收据 ID | 结果 |
| --- | --- | --- |
| 7.0.32 | zotero-7-linux-x64-abc98b06 | 通过 |
| 9.0.6 | zotero-9-linux-x64-4a7cd550 | 通过 |
| 10.0.1 | zotero-10-linux-x64-977fd0c6 | 通过 |
| 11.0.1 | zotero-11-linux-x64-5e040300 | 通过 |

完整 `npm run test:node` 29 个分片通过。全仓 ESLint 通过，Prettier 报告四个既有文件的格式问题。Windows、macOS 宿主测试与 E2E 晋级仍待执行。

Linux Zotero 11.0.1 使用隔离的 Committed Seed、当前源码 sidecar 和 dev 内容包执行 `npm run test:zotero:e2e`。设置 `ZOTERO_TEST_GREP='System E2E runner foundation|SL-01|AT-01|WS-01|WS-02'`，五项全部通过。运行记录为 `6e41615c-509e-4bee-b596-7b7d00953dc1`。早期 AT-01 单独复跑在测试通过后出现 esbuild 退出死锁，最终组合运行正常退出。
