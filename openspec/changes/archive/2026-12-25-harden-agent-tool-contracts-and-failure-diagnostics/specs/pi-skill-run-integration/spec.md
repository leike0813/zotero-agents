## ADDED Requirements

### Requirement: Explain missing submission
A completed turn without a sealed submission SHALL report the known contract failure and distinguish related tool evidence from the agent's explanation. Terminal runs SHALL hide unattended restart controls.

#### Scenario: Delegation fails before the agent stops
- **WHEN** the agent ends without submitting after a failed batch
- **THEN** the run fails without writeback and the owner can inspect the related failure evidence

#### Scenario: The agent recovers
- **WHEN** a valid output is sealed after a failed call
- **THEN** the earlier failure does not override successful settlement
