## Why

Topic discovery reads interests from the application projection. Development builds migrated the legacy interest record but published an empty projection, so discovery omitted the user's terms.

## What Changes

- Project the migrated interest record during initial adoption and pending Topic recovery.
- Recover an unchanged development-build projection when the retained legacy backup, current Topic and repository agree.

## Capabilities

### New Capabilities

### Modified Capabilities

- `synthesis-legacy-production-migration` gains a bounded repair for proven legacy interest projections.

## Impact

The Rust repository and sidecar startup own the repair. It uses existing Topic records, the migration backup and the existing discovery query.
