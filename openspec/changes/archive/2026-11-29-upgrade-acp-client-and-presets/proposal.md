# Proposal

## Why

Antigravity CLI and several other agent harnesses now publish ACP launch commands. Antigravity can require sign-in or structured setup input during session creation, and an authentication challenge during Chat restore must preserve the session the user is trying to reopen.

## What Changes

- Add nine ACP backend presets, including a local Antigravity CLI profile for `agy acp`. Existing profiles retain their saved launch settings.
- Identify Zotero Agents in the ACP v1 handshake and support native form elicitation on interactive connections.
- Keep Chat authentication retryable and restore the recorded remote session after sign-in.
- Document launch evidence, verification limits, and the distinction between the current ACP v1 client and the upstream v2 preview.

## Capabilities

### New Capabilities

- `acp-form-elicitation` — Negotiate, present, and settle transient ACP forms in Assistant Workspace.

### Modified Capabilities

- `acp-remote-session-resume` — Preserve the remote session across an authentication challenge.
- `backend-manager-ui` — Add launch previews for nine ACP agents with harness-specific launch options.

## Impact

ACP protocol and transport, ACP Chat and ACP Skills, Assistant Workspace owner controls, Backend Manager presets, and backend documentation.
