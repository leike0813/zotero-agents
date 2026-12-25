# Spec Delta

## MODIFIED Requirements

### Requirement: Search sources are explicit and frozen

The system SHALL offer only curated Exa/Tavily/Brave MCP, direct Brave/SearXNG/Perplexity and OpenAI/Anthropic/DeepSeek native sources. Only Exa SHALL default enabled. Saved order SHALL express fallback consent. A turn SHALL freeze enabled sources, configuration and credential identities/revisions. An enabled native source referencing the exact active model configuration SHALL move to the head for that turn only. Loading/saving SHALL remain offline; explicit testing SHALL operate on one complete saved source independently of enabled-chain admission.

#### Scenario: DeepSeek search uses an existing official connection

- **WHEN** DeepSeek Web Search runs against a selected DeepSeek model configuration
- **THEN** the broker SHALL use the official connection's API key only for the fixed DeepSeek search endpoint and return ranked web results
- **AND** a custom endpoint or a different provider SHALL be rejected before credential dispatch

#### Scenario: Same provider with a different account
- **WHEN** a source references a different model configuration from the active model
- **THEN** its saved priority remains unchanged

#### Scenario: Settings change during a turn
- **WHEN** saved source order changes
- **THEN** the active turn retains its original chain and later turns receive the new order

#### Scenario: Disabled source is tested
- **WHEN** an explicit test targets a complete saved disabled source
- **THEN** only that source executes under existing permission/credential policy without enabling it or selecting a fallback source

#### Scenario: Existing saved search order

- **WHEN** an older saved list has room for another source and contains neither the DeepSeek source nor a conflicting identifier
- **THEN** settings SHALL append DeepSeek Web Search disabled and preserve existing order and enablement
- **AND** the user SHALL be able to select a saved DeepSeek model card without supplying another secret or a search model override
