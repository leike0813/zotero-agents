## Decisions

Bind each Host assignment to the plugin-owned SkillRunner run key before remote execution. Bind the backend request ID when REST create returns. Persist the public reference for recovery. Credentials belong to the run and travel through its secret channel.

Use the original receipt and protected bundle for workflow settlement and handoff. REST continues to own backend status, waiting, authentication and cancellation. Keep the source run's actual terminal status when deciding whether its workspace can be reused.

Negotiate `skillrunner.workflow-delivery.v1` at dispatch. New workflows on stock backends continue using the existing REST contract. Persist the assigned reference when a backend opts in. A managed sequence successor requires a new positive negotiation. The provider and backend wire contract is documented in [SkillRunner workflow delivery](../../../../docs/components/acp-skillrunner-parity.md#skillrunner-workflow-delivery).

## Pinned backend evidence

The v0.7.9 baseline is `c79d77477c76451ada2ca8a49bfb7e8306e45bf1`. Its FastAPI handshake returned HTTP 200 with job support enabled and workflow delivery disabled. The installed and uploaded materializers both required `__SKILL_DONE__`, `kind`, and `ok` for the debug-host-queue-probe Skill in Codex auto mode. A completion marker alone failed both schemas.

The runtime environment vault separates requests. Governed HTTP MCP headers use the engine's shared secret configuration, so two runs using that definition cannot bind independent task credentials. These observations leave v0.7.9 on the REST path. The plugin's protocol tests use an opt-in backend fixture and the Host MCP handler.
