## ADDED Requirements

### Requirement: Non-ChatGPT connections support explicit card-level custom models

Built-in API-key and custom endpoint connections SHALL allow adding and editing card-level custom model declarations bound to the connection target without directory presence. Declarations SHALL state explicit positive limits, `text` input, tool support, and reasoning levels. ChatGPT connections SHALL reject custom models. Capability edits SHALL advance binding revision; renames SHALL preserve test evidence.

#### Scenario: Built-in provider uses a model absent from the directory
- **WHEN** a user adds a custom model card with explicit capabilities under a saved built-in provider connection
- **THEN** the card binds against that provider's accepted target, resolves for turns without implicit capability guessing, and survives subsequent public directory refreshes

#### Scenario: Custom model capabilities change while display name changes stay non-breaking
- **WHEN** a user renames a custom model card without altering its declared capabilities
- **THEN** its binding identity and applicable model test evidence remain valid
- **WHEN** the user changes `contextWindow`, `maxTokens`, `input`, `supportsTools`, or `reasoning`
- **THEN** the card's binding revision advances and prior model test evidence is invalidated

#### Scenario: ChatGPT subscription connection attempts to save a custom model
- **WHEN** a save supplies `customModel` on a connection whose `authVariant` is `chatgpt`
- **THEN** the configuration owner rejects the save before persistence

## MODIFIED Requirements

### Requirement: Static catalog and declarative overlay remain safe offline

The system SHALL use a pinned official Pi seed and the last compatible public snapshot offline. A sanitized read-only overlay SHALL accept any supported `PiExecutionApi` with default `authVariants` from `PI_API_AUTH_VARIANTS`, supplementing facts without changing saved connections, widening hard limits, enabling unsupported execution, or restoring retired models. Failed reads SHALL retain prior declarations; no credential or executable field SHALL be adopted.

#### Scenario: Invalid overlay follows a valid refresh
- **WHEN** an adopted overlay is followed by a secret, executable field, duplicate identity or illegal override
- **THEN** the refresh fails and the previous declarations and effective directory remain available

#### Scenario: Unknown model has no inferred capability
- **WHEN** a model lacks a necessary capability
- **THEN** that fact remains unknown and cannot establish execution requiring that capability

#### Scenario: Overlay declares an Anthropic or Google execution API model
- **WHEN** a valid `models.yml` overlay declares a model under `anthropic-messages` or `google-generative-ai` (such as under `minimax-cn` or `google`)
- **THEN** the normalizer adopts the entry with `api-key` authentication and merges it into the effective directory without requiring an OpenAI dialect

### Requirement: Custom endpoint boundary is explicit

Custom endpoints SHALL declare a supported `PiExecutionApi` (`openai-responses`, `openai-completions`, `anthropic-messages`, or `google-generative-ai`) with authentication admitted by `PI_API_AUTH_VARIANTS` (keyless endpoints SHALL use `openai-completions`). Remote endpoints SHALL use HTTPS; local network endpoints SHALL be marked for Local Network preflight. Configuration loading SHALL NOT perform implicit network discovery.

#### Scenario: Remote insecure endpoint
- **WHEN** a user saves a non-local HTTP custom endpoint
- **THEN** the configuration is rejected before persistence

#### Scenario: Keyed custom endpoint uses Anthropic Messages
- **WHEN** a user saves an API-key custom endpoint declaring `anthropic-messages`
- **THEN** the connection persists that dialect and retains it on subsequent edits without coercing back to an OpenAI dialect
