# 内置 Agent 首次使用验收

## 开发验证

- Windows x64、Zotero 10.0.2，使用独立源码副本、新建测试 profile、测试库和本地模拟模型运行 `npm run test:zotero:e2e`。8 项全部通过，运行记录为 `95cff8f2-dd2b-4b63-b5ff-ffac12ad89f1`。覆盖首次对话、自动 Skill Run、两步工作流、工作流表单和外部后端。原测试 profile 被占用，未关闭用户进程。
- 从空模型配置进入工作流，确认按钮禁用。进入内置 Agent 设置并配置本地模型后，原窗口恢复提交。仅靠窗口焦点事件时实机曾超时，增加配置变更监听后复验通过。实机通过后仅调整了设置窗口打开失败时使用的本地化键。
- Node 定向测试 301 项通过，范围为 runtime 242/256/270、ui 35/50、dashboard 242/250、tooling 164/165、workflows 49。覆盖草稿保留与取消、凭据失效、默认模型继承、禁用后端以及内容包安装和镜像回退。升级保留用已有持久化偏好重开表单验证，配置可用的内置模型不会覆盖已保存的外部后端，继承模型不会写成显式选择。
- `npm run check:content-package-release -- --current-branch` 通过 dev 频道校验。内嵌帮助由 `npm run build:help-docs` 生成，`npm run check:help-docs` 通过。
- 主工程、Dashboard 和 tests 的 TypeScript 检查、改动代码的 ESLint 与 Prettier 检查通过。

## 发布验收边界

本轮覆盖新建环境和既有配置的行为。C20 仍需使用发布候选 XPI 验证全新安装、实际订阅安装、旧版原地升级与真实账号连接。本机 10.0.2 与矩阵固定的 10.0.1 有补丁版本差异，缺少匹配的旧版升级基线。未执行完整 `npm test`。
