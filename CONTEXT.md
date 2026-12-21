# Zotero Agents

Zotero Agents 是在 Zotero 中组织、执行并呈现 Agent 工作流的插件。

Zotero Agents presents literature and knowledge-work capabilities over a Zotero library, keeping durable derived knowledge distinct from source material while presenting workflow and agent activity through shared user-facing concepts.

## Language

**内置 Pi Agent Runtime（Built-in Pi Agent Runtime）**：
由 Zotero Agents 随插件提供并管理生命周期的 Agent 执行能力，使用户无需配置外部 Agent backend 即可运行 Agent 任务。
_Avoid_: Pi Harness、内置 Harness

**Zotero Agent**：
内置 Pi Agent Runtime 在用户界面中的产品名称，适用于其 Conversation 与 Skill Run 入口。
_Avoid_: Pi Agent、内置 Pi Agent、内置 Agent

**外部 Agent（External Agent）**：
通过 ACP 接入 Zotero Agents、并持有自身运行时与配置的 Agent 在用户界面中的类别名称。
_Avoid_: ACP Agent（作为主要用户界面名称时）

**执行后端类型（Execution Backend Type）**：
Zotero Agents 用于区分任务执行路径的顶层类型，包括 ACP、SkillRunner、Generic HTTP、pass-through 与 Built-in Pi。
_Avoid_: Provider、模型 Provider、Agent 模型 Provider

**后端配置（Backend Configuration）**：
当前 Zotero profile 中归属于某种执行后端类型的配置；不同执行后端类型可以拥有不同的配置结构和数量。
_Avoid_: 模型配置、Provider 配置

**后端适配器（Backend Adapter）**：
Zotero Agents 将统一执行请求交给某种执行后端的适配实现。
_Avoid_: Provider、模型 Provider、执行 Provider

**Agent 模型 Provider（Agent Model Provider）**：
为 Agent 提供模型调用能力的服务类别；它位于执行后端内部，不属于 Zotero Agents 的执行后端类型或后端适配器。
_Avoid_: Backend Provider、执行 Provider、Backend Type

**ACP 模型 Provider（ACP Model Provider）**：
由 ACP backend 暴露并解析的 Agent 模型 Provider，其身份和配置语义归对应 ACP backend 持有。
_Avoid_: ACP Backend、Pi 模型 Provider

**Pi 模型 Provider（Pi Model Provider）**：
由内置 Pi Agent Runtime 调用并由 Zotero Agents 配置的 Agent 模型 Provider。
_Avoid_: Built-in Pi Backend、ACP 模型 Provider

**Pi Conversation（Pi 会话）**：
由 Zotero Agents 持有并通过内置 Pi Agent Runtime 执行的可持久化多轮交互，支持流式回复、取消、恢复、运行时模型选项和 Zotero 工具调用。
_Avoid_: 自由聊天、Pi Chat Session

**Pi Skill Run（Pi Skill 运行）**：
由工作流发起、通过内置 Pi Agent Runtime 执行并由工作流生命周期持有结果的 Agent 运行；它可以包含多轮交互，但不属于 Pi Conversation。
_Avoid_: Pi Conversation、ACP Skill Run

**Pi Skill Run Suspension（Pi Skill 运行暂停）**：
用户主动中断当前轮次后，Pi Skill Run 所处的可继续非终态。暂停不表示 Agent 通过 `ask_user` 等待回答，也不改变 Auto 或 Interactive 执行模式；继续时创建关联的新 Pi Runtime Turn。
_Avoid_: waiting_user、取消 Pi Skill Run

**Pi Runtime Session（Pi 运行时会话）**：
内置 Pi Agent Runtime 为 Pi Conversation 或 Pi Skill Run 创建的临时执行上下文。它持有当前存活的 Agent 状态，可以从持久化历史重建，本身不是持久化事实源。
_Avoid_: Pi Conversation、持久化会话

**Pi Runtime Turn（Pi 运行时轮次）**：
Pi Runtime Session 中一段可单独观察、取消并取得结构化终态的连续执行。同一 Pi Runtime Session 同时最多有一个活动轮次；轮次不跨越可持久化等待、窗口卸载、插件关闭或重启，继续执行时创建关联的新轮次。
_Avoid_: 工作流任务、Conversation

**Pi Model Invocation（Pi 模型调用）**：
Pi Runtime Turn 中一次具有独立身份的模型 Provider 调用，是 usage 与 cost 的最小记账单位；一个轮次可以包含多次模型调用。
_Avoid_: Pi Runtime Turn、完整 Agent 请求

**Pi Model Provider Configuration（Pi 模型 Provider 配置）**：
内置 Pi Agent Runtime 使用的、独立于既有 Backend Profile 的配置实体，明确绑定模型 Provider 的连接目标、认证变体、模型默认项与凭据引用。
_Avoid_: Pi Provider Configuration、Backend Profile、Provider Profile

**Pi 模型连接（Pi Model Connection）**：
用户保存的模型服务连接，确定服务商、连接目标和认证方式，可关联多个模型配置。ChatGPT 模型连接引用独立的 ChatGPT 注册，账户登录与模型连接是两个不同的对象。
_Avoid_: Backend Profile、ChatGPT 注册、单个模型

**Zotero Agents Pi Runtime Defaults（Zotero Agents Pi 运行时默认项）**：
当前 Zotero profile 中由 Zotero Agents 持有的通用、Pi Conversation、Pi Skill Run 默认模型选择及可选的自动标题模型。Pi Conversation 和 Pi Skill Run 未设置专用默认时继承通用默认。
_Avoid_: Pi 设置、OMP config

**Pi Model Provider Auth Variant（Pi 模型 Provider 认证变体）**：
同一 Pi 模型 Provider 下具有独立 endpoint 或认证方式的可配置身份，例如 API Key 与 OAuth 入口；凭据只能绑定到明确的认证变体。
_Avoid_: credential fallback、provider 登录状态

**Built-in Agent Credential Store（内置 Agent 凭据存储）**：
Zotero Agents 在当前 Zotero profile 内为 Built-in Pi Agent Runtime 持有并解析凭据的安全边界。凭据按用途使用类型化命名空间，例如 `model-provider` 与 `mcp-source`；模型 Provider 和 MCP Source 配置只保存不透明凭据引用。
_Avoid_: Oh My Pi auth store、Backend Profile 凭据、配置内明文 secret

**Pi OAuth Credential（Pi OAuth 凭据）**：
由 Pi Model Provider Configuration 对应的模型 Provider 授权流程产生、可刷新并由 Built-in Agent Credential Store 持有的凭据。
_Avoid_: OAuth token、登录 session

**ChatGPT Registration（ChatGPT 注册）**：
归属于已验证 ChatGPT 账户身份及签发的 client ID 的授权注册，区分同一账户在不同授权 workspace 下的连接。
_Avoid_: email account、Codex session

**ChatGPT Agent Host（ChatGPT 宿主）**：
以稳定安装身份区分的 Zotero Agents 本地运行环境；同一宿主可使用不同的 ChatGPT 注册，其身份独立于账户选择。
_Avoid_: ChatGPT account、临时授权请求

**Pi Model Catalog（Pi 模型目录）**：
描述 Pi provider/model 的身份、调用与推理能力、限制、定价和默认选项的版本化目录；目录事实与本项目对模型可用性的判断相区分。目录版本描述模型元数据的变化，与插件本体版本是不同的版本维度。
_Avoid_: live model list、provider profile model cache

**Pi Catalog Overlay（Pi 目录覆盖层）**：
由用户显式提供、经 Zotero Agents 规范化的只读模型声明，按字段补充或覆盖适用的目录事实；它描述模型，不表示账户可见性、凭据或执行权限。
_Avoid_: models.yml credential、OMP provider registry

**Pi Account Model Discovery（Pi 账户模型发现）**：
归属于特定凭据身份和认证变体的模型可见性与描述事实，表示对应账户在发现时返回的结果。
_Avoid_: public model catalog、实时账户权限

**Pi Model Selection Snapshot（Pi 模型选择快照）**：
为一次 Pi Runtime Turn 确定并冻结的配置身份、模型元数据、运行选项及来源版本集合，是该轮模型调用与费用估算共同采用的依据。
_Avoid_: current model setting、live provider selection

**Pi Reasoning Level（Pi 推理级别）**：
项目对不同 provider thinking/reasoning 参数提供的统一、可验证的用户选择。
_Avoid_: reasoning_effort、thinking（作为项目级概念时）

**Pi Agent Transcript（Pi Agent 转录）**：
由 Zotero Agents 持有、归属于一个 Pi Conversation 或 Pi Skill Run 的完整持久化 Agent 历史，是消息、轮次、工具活动、分支和压缩记录的唯一事实源。
_Avoid_: Pi History、AgentState messages、UI transcript cache

**Pi Transcript Projection（Pi 转录投影）**：
从 Pi Agent Transcript 派生、面向运行时、用户界面或模型请求的特定视图；它可以重建，不能反向成为持久化历史。
_Avoid_: Pi Agent Transcript、持久化副本

**Pi Context Reconstruction（Pi 上下文重建）**：
从 Pi Agent Transcript、所选压缩记录和当前有效的非持久化运行配置中重建模型上下文投影；它不调用模型或工具，也不产生外部副作用。
_Avoid_: replay、恢复执行、重放请求

**Execution Replay（执行重放）**：
再次发出模型请求、工具调用、Zotero mutation 或外部网络操作。它可能重复副作用，只有专门合同证明幂等并保留原幂等身份时才可自动执行。
_Avoid_: Pi Context Reconstruction、恢复投影

**Broker Operation Observation（Broker 操作结果查询）**：
按可信调用方范围与操作身份读取 Zotero Host Capability Broker 持有的执行证据。它不重新执行操作；缺少证据不表示未产生副作用。
_Avoid_: mutation retry、执行重放

**Pi Outcome Reconciliation（Pi 执行结果对账）**：
将迟到或恢复取得的权威执行证据关联到原工具调用，并重新判断 owner 的恢复阻塞。它不改写已取消或已封存的结果，也不自动续跑曾因结果未知而阻塞的任务。
_Avoid_: 自动重试、人工确认成功

**Tool Gateway（工具网关）**：
内置 Pi Agent Runtime 发起工具调用的唯一受控入口，负责把调用交给可信原生执行器或 Zotero capability broker；工具目录、策略、审批和审计均由 Zotero Agents 持有。
_Avoid_: Pi 内置工具、任意工具回调

**Agent Capability Envelope（Agent 能力包络）**：
Zotero Agents 授予某个 Pi Conversation 或 Pi Skill Run 的能力范围，包含工具 effect、工作区、预授权命令、网络和资源限制。包络内的调用可自动执行；越界调用必须暂停、拒绝或另行提升权限。
_Avoid_: 逐调用审批、全局自动批准

**Agent Tool Effect（Agent 工具效应）**：
Tool Gateway 用于组合描述一次工具调用安全含义的能力维度，包括 `bounded-read`、`workspace-mutation`、`code-execution`、`external-egress`、`external-mutation`、`local-network`、`zotero-mutation`、`host-control` 和不可授予的 `forbidden`。
_Avoid_: 工具风险等级、互斥工具类型

**Resource Policy（资源策略）**：
Zotero Agents 集中管理的工具与运行资源限制。Workflow 和 Skill 使用统一策略而不各自声明配额；执行路径只能声明它实际实施或明确标为信任约束的限制。
_Avoid_: Workflow 资源声明、逐任务配额申请

**Restricted Broker Mode（受限 Broker 模式）**：
未授予可信原生执行能力时使用的受限模式，只开放封闭、类型化并受策略约束的 Zotero、Web 和工作区工具。它不支持任意代码执行。
_Avoid_: 弱沙箱、沙箱失败回退

**Runtime Audit Tier（运行时审计层级）**：
Zotero Agents 根据生产默认、生产诊断模式或 Debug Build 选择的审计证据详细程度。所有层级共用同一隐私规则，只保存结构、引用和摘要，不复制语义正文、凭据或可复用 secret。
_Avoid_: 单一全量日志、未脱敏调试日志

**Pi Failure（Pi 失败事实）**：
Pi 执行路径中一次失败操作的结构化事实；它可以被 owner 用来决定终态，但本身不等同于 Pi Runtime Turn、Pi Conversation 或 Pi Skill Run 已失败。
_Avoid_: 原始异常、错误文案、owner 终态

**Managed Agent Workspace（受管 Agent 工作区）**：
由 Zotero Agents 为 Pi Conversation 或 Pi Skill Run 创建并管理生命周期的工作区，也是 Pi Runtime Session 唯一的工作目录和项目指令发现范围。插件物化的控制资源默认可信；模型生成内容、工具输出和用户提供的普通文件仍只作为数据处理。
_Avoid_: 项目工作区、临时目录

**External Workspace（外部工作区）**：
用户主动选择、生命周期不由 Zotero Agents 管理、仅在执行过程中按授权访问的现有目录或仓库。它永远不是 Pi Runtime Session 的工作目录，其中的 `AGENTS.md` 或其它控制资源不参与项目指令发现。
_Avoid_: 受管 Agent 工作区、session cwd、项目指令根

**Workspace Scope（工作区范围）**：
Zotero Agents 为某个 Pi Conversation 或 Pi Skill Run 授权的文件系统根集合，可以包含可写的受管工作区、scratch、只读运行资源，以及显式关联的产物或外部工作区。范围内可按授权自由读写；显式越界访问需要另行审批。
_Avoid_: 单一工作目录、宿主文件系统

**可信原生执行（Trusted Native Execution）**：
内置 Pi Agent Runtime 在用户授权后使用宿主原生 Shell 和命令的执行模式。它依赖受信 Agent 遵守能力包络，不表示存在操作系统级隔离。
_Avoid_: 强沙箱、受限 Shell、沙箱执行

**预授权命令集（Preauthorized Command Set）**：
Workflow 声明并经用户或项目策略授予的命令集合，绑定到具体 Workflow 版本。集合内命令可以自动执行，未声明命令仍可通过增量审批使用。
_Avoid_: Workflow 命令白名单、永久命令白名单

**代理网络访问（Brokered Network Access）**：
由 Tool Gateway 或服务连接代理并实施目标、凭据和操作边界的网络访问，包括公开 Web 读取和结构化服务操作。
_Avoid_: Shell 网络、代理环境变量

**外部状态变更（External Mutation）**：
通过代理网络工具或远程服务工具改变外部服务状态的操作；它与仅建立外部连接或读取数据的 `external-egress` 分开授权。
_Avoid_: external-egress、Zotero mutation

**直接原生网络（Direct Native Network）**：
宿主原生进程直接使用当前用户网络能力的访问方式。其 download、upload 或 unrestricted 授权表达受信 Agent 的执行意图，不构成域名级网络隔离。
_Avoid_: 域名沙箱、受限网络

**本地网络访问（Local Network Access）**：
访问 loopback、私网、link-local、本机服务或本地 IPC 端点的独立能力，不由普通互联网授权隐式包含。
_Avoid_: Direct Native Network、公开互联网访问

**Zotero 原生工具（Zotero Native Tools）**：
内置 Pi Agent Runtime 通过 Zotero capability broker 直接调用的文献库能力；其边界是稳定 DTO 和受控操作，不暴露原始 Zotero 运行时对象。
_Avoid_: Zotero Bridge 工具、直连 Zotero API 工具

**Pi Synthesis 工具（Pi Synthesis Tools）**：
内置 Pi Agent Runtime 经独立本地目录调用 Synthesis Client 的 29 项公开能力。Conversation 与 Skill Run 共用目录，Client 按调用延迟解析。输入以 Synthesis 协议 payload schema 为事实源；普通读取保留 canonical DTO、就绪状态和游标，超过 50 KiB 时返回资源限制。Topic context 的 `delivery:file` 和 planning context 写入 owner 管理的 JSON，filtered artifacts 以保留相对路径及 manifest 的工作区目录交付。三个维护工具经 Gateway 授权后提交操作并持久记录受理视图，状态由 `synthesis.operation.get` 显式查询。
_Avoid_: Broker Native 工具、Host Bridge MCP 工具、后台完成回执

**System End-to-End Test**:
A test that traverses a user-visible or public production path through a real Zotero process and the production plugin. When Synthesis is in scope, the current-source real Synthesis sidecar also participates; a controlled peer may replace only a system outside the boundary being tested.
_Avoid_: E2E directory test, full-suite test

**Contract Integration Test**:
A test that exercises a protocol or multi-module seam through production participants without traversing the complete System End-to-End path. Replacing the seam that carries the risk makes the evidence Contract Integration even when the test lives under an E2E directory or command.
_Avoid_: System E2E, unit test

**Reference**:
The literature-linking domain that covers extracted source citations, their canonical identities, matching decisions, review, and derived projections.
_Avoid_: Reference canonical, reference subsystem

**Source Reference**:
A citation or bibliographic claim extracted from one source item before canonical identity is resolved.
_Avoid_: Raw row, reference record

**Canonical Reference**:
The durable identity that unifies equivalent Source References and may be bound to a Zotero library item.
_Avoid_: Canonical record, merged reference

**Reference Match Proposal**:
A durable recommendation to bind a Source Reference to a library item or to redirect one Canonical Reference to another, pending an applicable decision.
_Avoid_: Match row, proposal record

**Reference Projection**:
A derived, readable view of current Reference facts for indexing, ranking, attention, or review.
_Avoid_: Reference JSON, read model row

**Citation Graph Application**:
The deep module that owns basis-bound Citation Graph reads, graph rebuild attempts, metrics and layout identity, and atomic graph/cache/attempt promotion over the local repository.
_Avoid_: Citation graph repository facade, runtime graph store

**ACP Tool Display Projection**:
The normalized display state derived from ACP tool-call reports and used consistently by ACP Chat, ACP Skills, transcript previews, and tool rows.
_Avoid_: Tool text helper, mirror-specific tool display

**Workflow Execution**:
One execution of a declared workflow, including its steps, dependencies, and required business outcomes. It is distinct from an individual Backend Run.
_Avoid_: Backend run, Agent session

**Workflow Step**:
A declared stage within one Workflow Execution. Its identity is distinct from the Backend Runs and result submissions associated with it.
_Avoid_: Backend run, result submission

**Workflow Control**:
The creation, admission, observation, cancellation, and recovery of a Workflow Execution. It is distinct from an Agent performing the work assigned to a step.
_Avoid_: Agent execution, result delivery

**Workflow Agent Execution**:
An Agent's performance of assigned Workflow Step work, using its execution context, inputs, and result contract. This role is independent of whether the Agent is managed by the Host or runs externally.
_Avoid_: Workflow control, backend invocation, result application

**Workflow Agent Execution Attempt**:
One assignment of Agent work to a Workflow Step, with its own execution scope. An attempt can contain multiple result submissions and is distinct from the backend-specific request or session that carries it.
_Avoid_: Result submission, workflow execution

**Workflow Execution Context**:
The Host-prepared description of authorized Workflow Step work, binding an Agent execution attempt to its workflow and Skill definitions, result contract, parameters, and input resources. It describes the complete work without requiring every resource's contents to be embedded.
_Avoid_: Backend prompt, workflow control request, full input bundle

**Workflow Execution Reference**:
A Host-issued reference identifying one Workflow Agent Execution Attempt in one Workflow Step. It selects the work a caller addresses but does not itself establish the caller's authority to perform it.
_Avoid_: Execution credential, result submission identity, backend request ID

**Workflow Result Submission**:
An identifiable candidate result and its referenced artifacts, bound to a Workflow Step and an Agent execution attempt. An accepted submission is immutable; a corrected result is a distinct submission within the same step.
_Avoid_: Backend result, file upload, execution attempt

**Backend Run**:
One invocation tracked by an execution backend, with its own termination outcome. Its termination does not by itself establish whether workflow results were delivered or applied.
_Avoid_: Workflow completion, result delivery

**Workflow Result Delivery**:
The Agent's explicit handoff of a workflow result and its referenced artifacts into Host custody for validation and application. Host custody means the complete result can be processed independently of the Agent's mutable working files; it does not establish application success or Backend Run termination.
_Avoid_: File upload, backend result fetch, workflow completion

**Workflow Result Application**:
The controlled application of delivered workflow results to managed business state. Its outcome is distinct from Backend Run termination.
_Avoid_: Agent completion, backend success

**Workflow Job Terminal Resolution**:
The read-only interpretation of one workflow job's local queue and canonical lifecycle facts, yielding both a terminal conclusion (missing, pending, locally ready, canonically ready) and a normalized slot status for the run seam.
_Avoid_: Terminal outcome, completion, job state

**Dashboard Host**:
The Zotero-process owner that composes Task Dashboard state, snapshots, actions, frame lifecycle, refresh scheduling, and cleanup behind the stable `dashboardHost.ts` lifecycle interface. The page renderer and wire contract remain separate owners.
_Avoid_: Task manager dialog, Dashboard page, Dashboard wire contract

**Runtime Persistence Governance**:
The policy domain that observes plugin-managed runtime data, reports integrity issues, and controls category-, issue-, and age-based cleanup while excluding durable knowledge and user-authored content.
_Avoid_: Runtime filesystem, persistence adapter, state store

**Zotero Host Capability Broker**:
The canonical process-local, JSON-safe capability interface for Zotero context, navigation, bounded library reads, metadata translation, and controlled mutations. It owns host capability semantics but not transport, authorization, approval, exposure, or remote file locality.
_Avoid_: Workflow hostApi, Host Bridge API, MCP tool registry

**Host Bridge Server**:
The embedded HTTP lifecycle owner for listener binding, authorization, request admission, operation replay, socket ownership, and shutdown. Private route adapters own path matching and route-family handling; the server does not define Zotero capability semantics.
_Avoid_: Host Bridge API, capability registry, generic HTTP router

**Workflow Host API Projection**:
The explicit member-level projection from the canonical broker into `WorkflowHostApi` v12, combined with trusted local workflow services and raw Zotero ref normalization. It is a separate compatibility surface and must not receive whole broker domains implicitly.
_Avoid_: Broker alias, common host API, universal host facade

**Workflow Host Contract Identity**:
The current Workflow Host version and its declared top-level capabilities and diagnostic flags. Package compatibility ranges, hook execution modes, and observed runtime availability are separate concepts.
_Avoid_: Capability summary, package compatibility policy, hook execution mode

**Workflow Host Contract Variant**:
The interactive or non-interactive availability rules applied to the Workflow Host API Projection. A variant defines which declared capabilities must be present without changing how workflow hooks are loaded.
_Avoid_: Hook execution mode, package load mode, runtime backend

**Research Bundle Materialization**:
The canonical conversion of selected paper refs into portable metadata, one preferred source, the standard analysis artifacts, and structured per-paper availability diagnostics. Selection roles, Product layout and registration, and direct-export delivery are separate concerns.
_Avoid_: Workflow bundle builder, direct-export packager, Research Bundle service

**Host Bridge Locality Projection**:
The sole remote-boundary conversion of process-local attachment DTOs into path-free opaque file handles or unavailable access descriptors. MCP reuses this projection through the Host Bridge capability handlers.
_Avoid_: MCP attachment adapter, localhost path mode, path passthrough

**Pi MCP Tool Source**:
An explicitly configured outbound MCP endpoint or stdio process supplying tools to the Built-in Pi Agent Runtime. Its connection and credential bindings belong to the Built-in Agent profile; its live tool catalog belongs to individual turns.
_Avoid_: Inbound Zotero MCP server, model provider, generic backend profile

**Pi Search Source**:
A configured member of the curated aggregate `web_search` chain with its own connection, enabled state and saved priority. Native search reuses an existing Pi model configuration's credential binding and selects a compatible search model; each turn owns its effective source chain.
_Avoid_: Anonymous `web_fetch`, arbitrary MCP tool, common default model

**Literature Retrieval Result**:
A literature-level search match identified by its source library and item, distinct from the individual source excerpts that support the match.
_Avoid_: Chunk result, vector record

**Retrieval Evidence Fragment**:
A locatable excerpt from an included Zotero library literature source or analysis artifact, retaining its owning literature identity and source kind. Its origin distinguishes original material from generated analysis; a generated excerpt is not original-paper evidence.
_Avoid_: Paper quote without provenance, vector record

**Topic Retrieval Result**:
A Topic-level search match identifying canonical Topic content. An excerpt may explain the match while retaining its identity as synthesized content.
_Avoid_: Similar paper, evidence fragment

**Similar Literature Recommendation**:
A literature recommendation for reading based on the research content of one reference paper. It is distinct from literature selected to answer a caller's explicit research question.
_Avoid_: Citation neighbor, associated Topic, duplicate paper

**Topic Discovery Candidate**:
A literature suggestion for a Topic's defined research interests that has not been adopted into its sources. A candidate is distinct from the Topic's synthesized conclusions and remains subject to its review decisions.
_Avoid_: Topic source paper, accepted evidence, Topic freshness

**Retrieval Application**:
The owner of derived retrieval corpus projections, index spaces, basis-bound query views and results, and internal rebuild publication. Original source facts and the public maintenance operation lifecycle have separate owners.
_Avoid_: Vector database facade, Synthesis page search

**Retrieval Projection**:
A rebuildable, potentially stale representation of included source material for retrieval, retaining source identity, kind, locator, revision, and embedding configuration identity alongside the metadata, excerpts, and vectors needed for search. Zotero and canonical Topic owners remain authoritative for the original facts.
_Avoid_: Library mirror, current-source authority, vector record

**Retrieval Embedding Configuration**:
A saved choice of embedding service connection, model ID, and query/document encoding settings for retrieval. It is distinct from the Agent's chat model configuration. The current Synthesis data root has one published vector index bound to a model ID and its encoding settings; compatible service connections can be switched without rebuilding that index.
_Avoid_: Chat default, Agent backend, vector database connection
