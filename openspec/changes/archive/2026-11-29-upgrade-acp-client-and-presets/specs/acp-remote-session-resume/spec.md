# Spec Delta

## MODIFIED Requirements

### Requirement: Safe Fallback

The system SHALL fall back to a new ACP session when remote restore fails for a reason other than required authentication.

#### Scenario: Restore requires authentication

- **GIVEN** a conversation has a persisted remote session ID
- **WHEN** `session/resume` or `session/load` returns an authentication-required error
- **THEN** the conversation SHALL enter an authentication-required state and retain that ID
- **AND** after successful authentication the client SHALL retry restoring that ID before creating a session.

#### Scenario: Restore fails

- **GIVEN** a backend declares restore support
- **AND** `session/resume` or `session/load` returns a non-authentication error
- **WHEN** the system handles the reconnect or prompt
- **THEN** it MUST call `session/new`
- **AND** it MUST update the persisted `remoteSessionId` to the new session id
- **AND** diagnostics MUST include restore failure and fallback events.

## ADDED Requirements

### Requirement: Chat exposes agent-managed authentication

ACP Chat SHALL expose the agent-managed authentication methods advertised by the active backend when session creation, restore, or prompting requires authentication.

#### Scenario: User chooses an advertised method

- **WHEN** the user chooses a supported authentication method for the current conversation
- **THEN** the client SHALL send `authenticate` with that method ID on the active connection.

#### Scenario: Authentication attempt fails

- **WHEN** the agent rejects the authentication attempt
- **THEN** the conversation SHALL return to the authentication-required state and keep the advertised methods available for retry.
