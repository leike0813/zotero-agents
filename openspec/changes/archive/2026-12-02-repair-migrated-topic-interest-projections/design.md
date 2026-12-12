## Context

The TypeScript repository persisted interests by Topic. The Rust discovery reader uses the interest field in the application projection. The current migration already retains the durable interest record.

## Goals / Non-Goals

Restore discovery inputs on initial migration, pending publication and eligible development upgrades. Preserve canonical files and the contents of later Topic updates.

## Decisions

Initial and pending publication use the copied interest record in the existing insertion transaction. For an existing projection, read the retained database backup read-only, match its materialized Topic and artifact basis, compare its interests with the retained repository fact, and reconstruct the original projection from validated canonical and legacy Topic sources. Recheck application records before updating only the interest column.

## Risks / Trade-offs

Users who removed the backup or updated their Topic may retain an empty projection. Incomplete evidence leaves that Topic available and eligible for normal future synthesis.
