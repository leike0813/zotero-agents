# 公告验收

- `tests/tooling/276-literature-migration-onboarding.test.ts`、`tests/tooling/release-announcements.test.ts`、`tests/ui/release-announcement-dialog.test.ts`、`tests/runtime/164-runtime-platform-services.test.ts` 经 tsx + Mocha 运行。106 项通过，3 项非 Windows 文件系统测试在 Windows 按条件跳过。覆盖升级、首次使用、关闭后续读、调试隔离、迁移提醒、构建校验、导航与操作。
- Windows Zotero 10.0.2 隔离测试副本使用 `ZOTERO_TEST_GREP="shows long release announcement"` 运行 `npm run test:zotero:ui`，2 项通过。实际构建主脚本含公告，测试 profile 记录首次版本 0.10.0。单页全宽、长正文滚动、翻页复位及 Esc 关闭通过。
- Chromium 在模拟宿主窗口中使用真实公告、弹窗渲染器和 CSS 检查 11 种语言的三页内容，780 × 680 与 430 × 570 均无正文横向溢出或页脚操作裁切。额外检查中文单页、欢迎页和深色窄窗。修复单页正文被限制在导航列的问题。
- 三份 TypeScript 配置、ESLint、Prettier、`npm run check:localization-governance` 与 dev 频道预检通过。
- 未在真实用户档案上安装历史 XPI 逐版升级，升级序列使用离线测试。未请求 GitHub Star，未执行完整 npm test 或发布。
