# Spec Delta

## MODIFIED Requirements

### Requirement: Browser authorization is attempt bound

User-initiated authorization SHALL own one bounded active attempt with fresh state, nonce and S256 PKCE. The listener SHALL bind HTTP 127.0.0.1 /auth/callback before the browser opens, and retain the exact URI through exchange. Duplicate, canceled, expired or stale callbacks SHALL NOT exchange twice or publish credentials.

#### Scenario: Repeated connect

- **WHEN** the same login is already active
- **THEN** the original request remains active without another browser authorization

#### Scenario: Callback fails state

- **WHEN** a callback has wrong or duplicated state or an OAuth error
- **THEN** no code is exchanged and no secret or callback URL enters UI/diagnostics

#### Scenario: Browser reports the callback outcome

- **WHEN** the loopback listener accepts or rejects an authorization callback
- **THEN** it SHALL return a self-contained, centered UTF-8 status page with the packaged project icon when available, light and dark themes, and motion only when reduced motion is not requested
- **AND** the page SHALL distinguish receipt from rejection and direct the user back to Zotero to confirm sign-in without exposing callback parameters, loading external resources or claiming token exchange succeeded

### Requirement: Renewal serializes rotation and preserves registration identity

Renewal SHALL be on demand and single-flight per registration, atomically saving the latest rotating material with revision/generation checks. A canceled waiter SHALL NOT discard an already-started renewal. Invalid or unconfirmed rotation SHALL require safe recovery rather than blind replay; deletion, replacement and shutdown SHALL prevent late restoration.

#### Scenario: Startup after the rotated credential was saved

- **WHEN** a registration still has a rotation marker and the saved credential decrypts with a changed revision, unchanged identity revision and matching account and client
- **THEN** startup SHALL reconcile the granted scopes and clear the marker before reporting registration status or admitting inference, without sending a refresh request
- **AND** an unconfirmed rotation SHALL remain blocked independently of other registrations

#### Scenario: Waiter cancels during refresh

- **WHEN** one caller cancels after a shared refresh starts
- **THEN** its wait ends while the owner settles and stores the rotation for remaining callers

#### Scenario: Credential removed during refresh

- **WHEN** the credential is removed before the response commits
- **THEN** the response cannot recreate it
