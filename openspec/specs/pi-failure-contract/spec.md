# Pi failure contract

## Purpose

Provides stable structured identities for failures in Pi execution so canonical owner facts, outcomes and privacy-safe diagnostics can refer to one observation without duplicating its semantic payload.

## Requirements

### Requirement: Canonical failure identity and classification

Pi execution SHALL normalize failures to a project-owned core containing failureId, origin, category, code, retryability and effect certainty. Corresponding owner failures SHALL commit once to canonical transcript before their audit evidence; propagation SHALL reuse the same identity. Classification and severity SHALL use one code policy. An upper-level genuinely distinct failure SHALL receive a separate identity. Raw exceptions and credentials SHALL NOT become core fields.

#### Scenario: Provider failure propagates

- **WHEN** a classified Provider failure terminates a turn
- **THEN** its canonical failure identity is reused by turn and owner projections and audit references it once

#### Scenario: Failed failure persistence

- **WHEN** the canonical failure cannot be committed
- **THEN** existing recovery behavior is preserved and diagnostics report missing evidence without fabricating a durable reference

### Requirement: Failure facts are outside model history

Failure observations SHALL remain non-context canonical facts. Existing histories SHALL remain readable without migration or invented historical IDs. Effect uncertainty SHALL remain distinct from a failure-cause category, and a failure observation SHALL NOT alone determine an owner outcome.

#### Scenario: Context rebuild after failure

- **WHEN** the next context is reconstructed from a transcript containing a failure observation
- **THEN** the observation is excluded from model input while committed semantic messages retain their normal meaning

### Requirement: SIWC failures expose only safe recovery evidence

SIWC failures SHALL use one project-owned classification and failure identity. Allowed evidence SHALL be limited to HTTP status, source category, recognized recovery cause, validated request ID and known unsupported parameter. Unknown errors SHALL remain unknown/non-retryable; bodies, headers, native exceptions, tokens and free-form provider detail SHALL not enter propagated failures.

#### Scenario: Unknown provider error

- **WHEN** an unrecognized private error body reaches the Provider boundary
- **THEN** the caller receives only a safe unknown failure without inferred retry or copied detail

### Requirement: Safe failure evidence
Failure observations SHALL retain allowlisted stage and cause evidence at first capture, reuse failure identity and exclude raw exceptions, payloads, headers, paths and secrets.

#### Scenario: Safe failure evidence
- **WHEN** an old failure lacks evidence
- **THEN** the UI marks missing evidence and does not infer a private cause

### Requirement: Allowlisted failure evidence

Pi failure evidence SHALL retain only allowlisted bounded fields: closed-set cause, recognized parameter, provider error code and type, request identifier, tool name, stage, exception type, HTTP status, capability and invocation identity. Sanitization SHALL run at capture and every projection. Raw provider bodies, headers, exception messages, prompts, payloads, paths, credentials and free-form detail SHALL NOT enter evidence or visible text.

#### Scenario: Safe structured evidence explains a failure

- **WHEN** a provider failure carries a recognized cause, parameter, HTTP status and request identifier
- **THEN** the sanitized evidence preserves those allowlisted values and the user sees a localized explanation and suggestion
- **AND** the primary summary contains no technical code or provider identifier

#### Scenario: Unsafe or echoed provider values are discarded

- **WHEN** a provider error supplies an unknown cause, an arbitrary parameter name, an identifier outside the bounded shape, a token, a path or free-form message text
- **THEN** those values are absent from safe evidence, canonical failure facts and user-visible text

### Requirement: Localized failure presentation

One shared contract SHALL produce localized `title`, `reason`, `suggestion`, `technicalDetails` and `summary` from `presentPiFailure(code, evidence?, legacyHttp?)`. `summary` SHALL contain the user reason and suggestion and SHALL NOT contain failure or provider codes, request or invocation identifiers, or legacy raw text. Technical identifiers SHALL remain in `technicalDetails`. `piFailureSummary(code, legacyHttp?, evidence?)` SHALL return the same summary while preserving two-argument callers.

#### Scenario: Historical failure uses compatibility presentation

- **WHEN** an old record has only a failure code and a legacy `HTTP 4xx` or `HTTP 5xx` text value
- **THEN** presentation recovers only the bounded HTTP status and shows a localized fallback explanation
- **AND** arbitrary content in the legacy string is never echoed

#### Scenario: Unknown historical code

- **WHEN** a stored failure code is not recognized by the current failure policy
- **THEN** presentation shows a localized unrecognized explanation with an inspection suggestion
- **AND** it does not infer a provider cause from free-form text
