## Why

Zotero Agents 0.9.0 changes how Synthesis runs and how reference and citation data are stored. Users upgrading from 0.8.4 need a short explanation and a direct route to the migration wizard. New users should be able to read the same introduction on first launch.

## What Changes

- Ship localized release notes with the plugin. Show each announcement once per profile and once per startup in debug mode.
- Offer the issued migration preview inside an open announcement when the startup scan finds legacy data.
- Include a repository link and an optional user-initiated GitHub CLI Star action.
- Complete the existing ACP form translations in the nine locales that lacked them.

## Capabilities

### New Capabilities

- `release-announcements` covers startup display, release-owned content and repository actions.

### Modified Capabilities

- `literature-migration-onboarding` covers delivery of candidate reminders through the announcement or the existing dialog.

## Impact

Plugin startup, profile preferences, the migration coordinator, runtime dialogs, bundled Fluent resources and their tests.
