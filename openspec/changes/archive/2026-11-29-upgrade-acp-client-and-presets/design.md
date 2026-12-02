# Design

## Context

ACP Chat and ACP Skills share the native connection adapter. The adapter already handles permission requests and JSON-RPC traffic across the supported transports. Assistant Workspace already routes actions and publishes bounded controls for an individual conversation or run.

## Goals / Non-Goals

**Goals**

- Use the ACP v1 wire contract for native forms before and after session attach.
- Keep authentication and form replies on the connection that requested them, with owner-scoped controls in Assistant Workspace.
- Preserve current backend profile and transcript storage formats.

**Non-Goals**

- ACP v2 preview adoption, terminal or URL elicitation, and supervision of external authentication flows.

## Decisions

- Advertise the form capability through the adapter only when its caller supplies an interactive form handler. Let the receive loop continue while inbound requests are pending, so a form or a permission request cannot block the peer's responses or cancellation notifications.
- Validate inbound form scope against the connection's known or attaching session or its outstanding client request. Project supported form fields through the existing owner-control contract. Bind submission to the selected owner and form ID and validate it again on the host before writing the JSON-RPC response.
- Reuse the Assistant Workspace hint and permission drawer. The form draft belongs to the form and owner, and region updates follow the existing signature boundaries. ACP Skills shares its prompt timeout pause accounting between forms and permissions.
- Normalize ACP authentication errors at the adapter boundary. Chat retains the remote session ID and attempts the same restore after authentication. Only agent-managed methods are presented as in-client sign-in actions.
- Keep presets host-owned. Use the installed Antigravity CLI and its own configuration. Keep the saved profile format and existing profile values, so adding the presets requires no data migration.

## Risks / Trade-offs

- Agent requests can carry private data. Form values stay out of transcript and persistent state. Interactive form connections suppress raw stdout capture because that stream can include the form payload.
- Harness launch evidence varies by surface and version. The preset documentation records the Wiki snapshot, upstream command evidence, and the verification performed for each addition. Antigravity lifecycle acceptance is performed separately by the user.
