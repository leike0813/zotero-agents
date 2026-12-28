# Tasks

## 1. 复现与边界

- [x] 1.1 在 `tests/runtime/270-pi-skill-run-integration.test.ts` 复用现有模拟执行器，先用合成的十个文献分析批次复现误拒。验证已授权时可交付十份可读草稿、无重复审批。
- [x] 1.2 扩展现有用例覆盖深读文件与只读 JSON、两类 Topic 和导出只读、检索入库仅委派文件，以及草稿成功、混合写入被拒、后续草稿成功。
- [x] 1.3 对照现有 Conversation 和网关测试，补足缺失的父级资源授权、交互批次审批、Auto 开关、审批恢复后范围变化场景。仅为缺失行为增加断言。

## 2. 简化派发

- [x] 2.1 在 `src/modules/piSubagent.ts` 收窄全量禁写规则，区分文件与库写入。复用现有授权判断，让分类、预检与实际执行使用一致的范围，禁止项不触发审批。
- [x] 2.2 核对 `src/modules/piSkillRun.ts` 和 `src/modules/piToolGateway.ts` 的父级授权传递，只在必要处调整。保留默认只读、现有审批开关、路径校验、独立失败和物理结算。
- [x] 2.3 使工具说明与实际可用范围一致，核对 `src/modules/piTurnPreparation.ts`，明确工作区交付、私有临时文件和只读返回的区别。避免重复维护 Skill 名单。

## 3. 验收

- [x] 3.1 运行 runtime 245、256、270、304 定向测试，验证文件越界拒绝、临时目录隔离与清理、Conversation 审批兼容性和十批交付，记录结果。
- [x] 3.2 在 `docs/dev/pi-runtime-acceptance.md` 补充委派验收边界，区分模拟结果和实机证据。完成相关类型检查及 OpenSpec 严格校验。

## 验证记录

2026-12-24，Windows。修复前模拟派发的十项草稿均在启动前返回 `policy_denied`。修复后十份文件均可读，同批越权项独立失败。使用模拟模型和临时工作区，未运行真实 Zotero 或外部模型。

`node --import tsx node_modules/mocha/bin/mocha tests/runtime/245-pi-tool-gateway.test.ts tests/runtime/304-pi-subagent-files.test.ts tests/runtime/256-pi-conversation-integration.test.ts tests/runtime/270-pi-skill-run-integration.test.ts --require tests/setup/zotero-mock.ts --timeout 30000 --exit --reporter dot`

首次联跑时，已有的冻结输出 Schema 用例在轮询结束后仍为 `deferred`，随后清理目录返回 `ENOTEMPTY`。未改动该用例，单独复测通过，四组重新联跑 126 项全部通过。另通过主项目 `tsc --noEmit`、改动 TypeScript 文件的 ESLint 和改动源码、测试及验收文档的 Prettier 检查。
