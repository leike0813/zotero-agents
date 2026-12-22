# Spec Delta

## ADDED Requirements

### Requirement: Agent Fake-IP proxy compatibility

The Agent SHALL provide one default-off setting for public HTTPS hostnames resolving into 198.18.0.0/15 across brokered search, fetch and HTTP MCP. The setting SHALL NOT authorize private networks, IP literals, metadata endpoints or unrelated peers.

#### Scenario: Compatibility is off

- **WHEN** a request needs Fake-IP compatibility
- **THEN** the broker reports `pi_network_fake_ip_approval_required` and the settings UI directs the user to the shared control.

#### Scenario: Compatibility is enabled

- **WHEN** a public HTTPS hostname resolves to a synthetic address and connects to that address
- **THEN** the broker allows it with normal TLS checks and rechecks every redirect.

#### Scenario: Independent restrictions survive

- **WHEN** DNS also returns a private or metadata address, or a stale Exa grant exists
- **THEN** private access still requires its own approval, metadata remains denied and the Exa grant cannot enable compatibility.
