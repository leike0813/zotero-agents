## ADDED Requirements

### Requirement: Physical retry evidence isolation

Each physical model attempt SHALL own its invocation identity and sanitized evidence. Starting a retry SHALL clear the previous attempt's evidence before the next request, while the preceding invocation settles with its own evidence. A failed attempt followed by a successful retry SHALL NOT produce a turn failure or canonical `failureId`.

#### Scenario: Retry succeeds after an earlier failure

- **WHEN** the first physical attempt fails with provider evidence and the next attempt completes successfully
- **THEN** the failed attempt retains its own invocation record
- **AND** the turn completes without a final failure, user-visible failure summary or new `failureId`

#### Scenario: Retries exhaust with distinct request evidence

- **WHEN** each physical attempt fails with different request identifiers or causes and the final attempt determines terminal failure
- **THEN** the final failure evidence describes only the final attempt
- **AND** one committed canonical failure identity is referenced by the terminal and owner projections

### Requirement: Final failure identity

When execution ends in failure, the owner SHALL commit one `failure_observed` core for the final observed failure before the terminal fact and project that `failureId`. Repeated settlement SHALL reuse the identity. A later genuinely distinct failure SHALL receive a new identity.

#### Scenario: A later distinct failure gets a new identity

- **WHEN** an owner later fails for a cause distinct from an earlier committed failure
- **THEN** the new observation receives a separate `failureId`
- **AND** the earlier failure identity remains unchanged
