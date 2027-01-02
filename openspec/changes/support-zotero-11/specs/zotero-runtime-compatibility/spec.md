## RENAMED Requirements

- FROM: `### Requirement: 插件 SHALL 支持 Zotero 7、9 与 10`
- TO: `### Requirement: 插件 SHALL 声明受支持的宿主版本范围`
- FROM: `### Requirement: Pi failure visibility accepts Zotero 7, 9 and 10 in normal mode`
- TO: `### Requirement: Pi failure visibility covers supported Zotero versions in normal mode`

## MODIFIED Requirements

### Requirement: 插件 SHALL 声明受支持的宿主版本范围

插件清单 SHALL 允许安装在 Zotero 7、9、10 和 11 正式版，并拒绝超出该维护版本声明范围的宿主版本。

#### Scenario: 支持范围内安装

- **WHEN** 用户在 Zotero 7、9、10 或 11 正式版安装插件
- **THEN** 安装清单 SHALL 接受该宿主版本

#### Scenario: 支持范围外安装

- **WHEN** 用户在低于 Zotero 7 或高于 Zotero 11 的宿主版本安装插件
- **THEN** 安装清单 SHALL 拒绝该宿主版本

### Requirement: 运行时 SHALL 统一归一化 Zotero 主版本

需要发布宿主版本元数据的运行时表面 SHALL 将 Zotero 7、9、10 和 11 分别归一化为稳定主版本值，并将其他或不可解析值归类为 unknown。

#### Scenario: 已支持的主版本

- **WHEN** 宿主版本字符串以 7、9、10 或 11 作为语义主版本
- **THEN** 所有运行时消费者 SHALL 得到对应的 `7`、`9`、`10` 或 `11`

#### Scenario: 未识别的主版本

- **WHEN** 宿主版本缺失、不可解析或不在已支持集合中
- **THEN** 所有运行时消费者 SHALL 得到 `unknown`

### Requirement: 兼容实现 SHALL 保持 Zotero 插件运行时边界

Zotero 11 兼容实现 SHALL 继续使用 Zotero/Gecko 可用的宿主 API，不得向插件运行路径引入仅 Node.js 环境可用的模块或全局对象。

#### Scenario: 插件代码在 Zotero 中加载

- **WHEN** Zotero 7、9、10 或 11 加载插件运行时代码
- **THEN** 兼容路径 SHALL 不依赖 Node.js 专属 API

### Requirement: Pi failure visibility covers supported Zotero versions in normal mode

Localized Pi failure explanation, sanitization, physical-retry identity isolation, historical fallback and independent writeback presentation SHALL work on Zotero 7, Zotero 9, Zotero 10 and Zotero 11 without Diagnostic Mode and without Node-only APIs. Acceptance SHALL cover Conversation, Skill Run, transcript and Dashboard with the same safe evidence and DOM-isolation behavior on each supported host major.

#### Scenario: Zotero 7 normal-mode failure

- **WHEN** a supported Zotero 7 host presents a classified provider failure in normal mode
- **THEN** the localized explanation, suggestion and separate technical details render without a Node runtime or Diagnostic Mode

#### Scenario: Zotero 9 and 10 normal-mode failure

- **WHEN** supported Zotero 9, 10 or 11 hosts present that failure and related legacy and writeback cases
- **THEN** the visible explanation and isolation behavior match Zotero 7 without recreating unrelated regions

#### Scenario: Host check is unavailable

- **WHEN** a required Zotero host is unavailable for verification
- **THEN** the host item remains incomplete or blocked in the acceptance record
- **AND** Node-only or single-host evidence does not certify it
