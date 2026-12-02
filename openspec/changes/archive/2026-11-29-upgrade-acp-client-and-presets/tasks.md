# Tasks

## 1. ACP v1 transport and Chat recovery

- [x] 1.1 Implement client identification, version negotiation and request-scoped form handling. Verify typed replies, invalid scopes and cancellation in the ACP connection tests.
- [x] 1.2 Expose advertised agent-managed authentication and retry Chat restore with the recorded session ID. Verify authentication-required restore in the Chat session manager tests.

## 2. Assistant Workspace forms

- [x] 2.1 Connect transient forms to interactive Chat and Skills owner controls and share Skills timeout accounting with permission waits. Verify Chat and Skills form routing in the ACP UI tests and document the owner-control contract.
- [x] 2.2 Render the native form controls in the shared drawer and preserve the draft during transcript updates. Verify typed input, dismissal and drawer DOM identity in the Assistant Workspace chrome tests.

## 3. ACP preset catalog

- [x] 3.1 Add the nine backend presets and document source and verification evidence, with Antigravity using the installed CLI. Verify launch previews in the Dashboard backend manager tests.

## 4. Integration

- [x] 4.1 Run the ACP, Assistant and Dashboard Node test domains, TypeScript checks for the plugin and the affected pages, and strict OpenSpec validation.

## Workflow follow-up

- The user will test the `agy acp` lifecycle directly.
