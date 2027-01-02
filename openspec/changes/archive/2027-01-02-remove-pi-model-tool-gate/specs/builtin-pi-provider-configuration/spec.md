# Spec Delta

## MODIFIED Requirements

### Requirement: Static catalog and declarative overlay remain safe offline

The system SHALL use a pinned official Pi seed and the last compatible public snapshot offline. A sanitized read-only overlay SHALL accept any supported `PiExecutionApi` with default `authVariants` from `PI_API_AUTH_VARIANTS`, supplementing facts without changing saved connections, widening hard limits, enabling unsupported execution, or restoring retired models. Failed reads SHALL retain prior declarations; no credential or executable field SHALL be adopted.

#### Scenario: Invalid overlay follows a valid refresh
- **WHEN** an adopted overlay is followed by a secret, executable field, duplicate identity or illegal override
- **THEN** the refresh fails and the previous declarations and effective directory remain available

#### Scenario: Unknown model has no inferred capability
- **WHEN** a model lacks a necessary capability
- **THEN** that fact remains unknown and cannot establish execution requiring that capability

#### Scenario: Agent tools come from the Gateway
- **WHEN** a Conversation, Skill Run or Subagent prepares a turn with authorized tools
- **THEN** the request includes the frozen Gateway tools regardless of catalog or saved tool flags
- **AND** provider rejection follows the normal failure path without silently dropping tools

#### Scenario: Overlay declares an Anthropic or Google execution API model
- **WHEN** a valid `models.yml` overlay declares a model under `anthropic-messages` or `google-generative-ai` (such as under `minimax-cn` or `google`)
- **THEN** the normalizer adopts the entry with `api-key` authentication and merges it into the effective directory without requiring an OpenAI dialect

### Requirement: Model tests prove only the captured model invocation

Model tests SHALL require an explicit user action against saved complete configuration and disclose possible usage. Each SHALL make one short inference without tool execution or automatic retries, correlate connection/model/request/target/options/authentication identity and accept only actual validated completion. A test SHALL NOT change defaults, automatically enable sources or resume tasks; quota recovery SHALL reuse existing registration admission.

#### Scenario: Connection identity changes before test completion
- **WHEN** a replacement credential or target is saved while an earlier probe is outstanding
- **THEN** the earlier result cannot certify the new model binding or remove its registration pause

#### Scenario: One model completes a test
- **WHEN** its actual response completes and validates
- **THEN** only that model's applicable result becomes completed, without certifying other models on the connection

### Requirement: Non-ChatGPT connections support explicit card-level custom models

Built-in API-key and custom endpoint connections SHALL allow adding and editing card-level custom model declarations bound to the connection target without directory presence. Declarations SHALL state explicit positive limits, `text` input, and reasoning levels. ChatGPT connections SHALL reject custom models. Capability edits SHALL advance binding revision; renames SHALL preserve test evidence.

#### Scenario: Built-in provider uses a model absent from the directory
- **WHEN** a user adds a custom model card with explicit capabilities under a saved built-in provider connection
- **THEN** the card binds against that provider's accepted target, resolves for turns without implicit capability guessing, and survives subsequent public directory refreshes

#### Scenario: Custom model capabilities change while display name changes stay non-breaking
- **WHEN** a user renames a custom model card without altering its declared capabilities
- **THEN** its binding identity and applicable model test evidence remain valid
- **WHEN** the user changes `contextWindow`, `maxTokens`, `input`, or `reasoning`
- **THEN** the card's binding revision advances and prior model test evidence is invalidated

#### Scenario: ChatGPT subscription connection attempts to save a custom model
- **WHEN** a save supplies `customModel` on a connection whose `authVariant` is `chatgpt`
- **THEN** the configuration owner rejects the save before persistence
