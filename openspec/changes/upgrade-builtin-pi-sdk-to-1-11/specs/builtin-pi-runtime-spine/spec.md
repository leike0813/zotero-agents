## MODIFIED Requirements

### Requirement: Native runtime details stay inside the module

The runtime SHALL publish only project-owned event, result, and failure data; native Agent, Provider, model-stream event, and state objects SHALL NOT cross its interface. The browser bundle SHALL NOT require a Node.js runtime. The supported Pi core and AI SDK version SHALL be exactly 1.11.0, and this version SHALL not change the project-owned runtime contract.

#### Scenario: Faux turn runs in Zotero

- **WHEN** a deterministic faux turn runs inside the supported Zotero browser host with Pi core/ai 1.11.0
- **THEN** its normalized result matches the Node behavior without loading a Node builtin or exposing native SDK objects
