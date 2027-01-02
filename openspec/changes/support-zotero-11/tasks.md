## 1. Implementation
- [x] 1.1 Pin the 11.0.1 source and extend installer, diagnostics and content compatibility
- [x] 1.2 Bind toolbar and sidebar docks to live views and isolate windows
- [x] 1.3 Preserve navigation, selection and singleton ownership
- [x] 1.4 Extend the host matrix and add real-host regression scenarios
- [x] 1.5 Update support documentation and run focused tests and type checks

## 2. Acceptance
- [ ] 2.1 Verify build inputs and produce a current XPI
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
