## ADDED Requirements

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
