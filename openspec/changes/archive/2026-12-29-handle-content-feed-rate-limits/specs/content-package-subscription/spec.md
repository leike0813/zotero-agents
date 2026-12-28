# Spec Delta

## MODIFIED Requirements

### Requirement: Content requests SHALL have bounded fallback

Feed reads SHALL have a 15-second total deadline. Each ZIP candidate SHALL have a 15-second header deadline, 30-second inactivity deadline and 120-second total deadline. Timeout SHALL stop the attempt and permit sequential fallback.

#### Scenario: Concurrent checks for the same subscription

- **WHEN** checks overlap for the same channel and ordered source configuration
- **THEN** they SHALL share the in-flight feed resolution, including fallback and backoff, and release it after success or failure so a subsequent check reads again

#### Scenario: The primary feed is rate-limited

- **WHEN** the primary feed returns HTTP 429 and a fallback source is configured
- **THEN** the client SHALL proceed to the configured fallback without retrying the primary

#### Scenario: A feed is rate-limited without a remaining fallback

- **WHEN** the only official source or the last custom source returns HTTP 429
- **THEN** the client SHALL retry at most once within the remaining read deadline, honoring Retry-After seconds or HTTP date and otherwise waiting one second
- **AND** the client SHALL skip the retry if the delay consumes the remaining budget and preserve the HTTP status in failed source diagnostics

#### Scenario: Headers or body stall

- **WHEN** headers do not arrive or the body stops delivering bytes within the applicable deadline
- **THEN** the request SHALL be aborted, waiting SHALL settle and the next candidate SHALL be attempted

#### Scenario: Continuous slow transfer exceeds the total deadline

- **WHEN** bytes continue arriving but the attempt exceeds 120 seconds
- **THEN** the plugin SHALL abort that attempt and try the next source

#### Scenario: Explicit release assets are selected

- **WHEN** the feed declares explicit download URLs
- **THEN** the installer SHALL try those URLs once each and SHALL NOT append feed-relative ZIP URLs

#### Scenario: Relative-only feed is selected

- **WHEN** the feed provides only a relative artifact path
- **THEN** the installer SHALL resolve it against configured feed roots and verify every candidate against the selected feed
