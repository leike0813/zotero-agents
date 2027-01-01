## Implementation and evidence

- [x] 1. Probe installed and uploaded packages and run-scoped MCP credentials on v0.7.9.
- [x] 2. Bind SkillRunner's assignment and task credential to the shared Host owner.
- [x] 3. Coordinate foreground, background and recovered terminal observations using the Host receipt.
- [x] 4. Preserve the real backend outcome across sequences and workspace reuse.
- [x] 5. Exercise independent concurrent runs and receipt recovery with an opt-in backend fixture and the Host MCP handler.
- [ ] 6. After mainline integration, verify on Zotero with a deployed backend implementing the negotiated delivery protocol.

## Archive evidence

The handshake, opt-in client, concurrent Host MCP delivery and late backend failure cases passed during closeout. The pinned v0.7.9 backend does not negotiate this protocol. Keep the deployment check open in [the acceptance checklist](../../../../docs/dev/zotero-e2e.md#workflow-delivery-acceptance).
