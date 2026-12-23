## ADDED Requirements

### Requirement: Execution SDK upgrades preserve independent model data

SDK upgrades SHALL preserve the pinned seed, compatible public snapshot, profile cache, saved bindings and provider defaults.

#### Scenario: Execution SDK is upgraded

- **WHEN** Pi core/ai is upgraded to 1.11.0
- **THEN** the independently pinned seed, compatible snapshot, profile cache, saved bindings and defaults remain available without implicit migration or reset
