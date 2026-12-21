## Context

Startup already scans the personal library for legacy literature data. That scan has its own completion marker and can finish before or after a window opens.

## Decisions

- Keep the announcement ID and Fluent message IDs in a release-owned declaration. Persist seen IDs per profile after rendering. This lets a beta and its final release share copy. Debug startup bypasses both reading and writing this history.
- Use the first ready main window to open the non-modal toolkit dialog. Schedule other startup prompts after it closes. The migration coordinator continues its read-only scan independently and owns the issued preview. An open announcement can deliver its reminder and forward the user's choice.
- Resolve the repository from package metadata. Probe for GitHub CLI locally and run a bounded, non-interactive Star request only after a click. The repository link also serves users without a configured CLI.

## Risks / Trade-offs

- Closing the window before results arrive could lose a migration reminder. The migration coordinator delivers its existing dialog when the announcement can no longer display the result.
- Login state and network availability can change after CLI discovery. The window reports the request outcome and keeps the repository link available.
