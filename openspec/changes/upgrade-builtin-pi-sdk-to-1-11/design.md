# Design

## Context

既有 `upgrade-builtin-pi-runtime` 阶段使用 core/ai 1.0.0。当前候选把两个执行包升级到精确 1.11.0；模型目录已由独立 seed、快照和用户 overlay 管理，不应跟随执行 SDK 版本联动。

## Decisions

- **精确版本**：`@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai` 均固定为 1.11.0，候选依赖身份同时由 package manifest 和 lockfile 证明。
- **独立 seed**：升级不得隐式改写 seed、重建目录、清理 profile 缓存、丢弃连接/模型绑定或覆盖默认选择。Seed 的独立准备与 freshness 流程仍是唯一事实来源。
- **项目 runtime 边界**：原生 SDK 类型和对象不跨 runtime owner 接口；请求消息、工具声明、事件、终态与已知失败仍按项目 DTO 归一化。等待、取消、未知效果和物理 settlement 继续服从项目状态机。
- **浏览器运行**：SDK 入口及其可达依赖不得使 Zotero bundle 要求 Node builtin、Node global 或服务端 runtime。验收检查最终浏览器 bundle 的真实可达图。
- **证据身份**：1.0.0 的旧回执不重新绑定。1.11.0 的 Node 行为、浏览器 bundle 与已安装候选结果分别记录，并受 clean candidate 身份约束；未完成项保持 missing/failed。

## Validation

按未完成任务验证 manifest 与 lock 的精确版本、目录 seed/cache/config 保留、请求工具和消息边界、取消/未知效果/结算，以及 Zotero browser bundle 检查。真实宿主结果必须绑定实际宿主和候选 XPI；定向 Node 结果不代替安装验收。
