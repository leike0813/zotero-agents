# Design

## Context

The workflow result handle owns a staged ZIP and may also own a separate extraction directory. Workflow availability, request preparation, and canonical writes share the Broker, while legacy recovery uses the migration reader. See [the proposal](proposal.md) for the faults this change addresses.

## Goals / Non-Goals

Keep cleanup independent of workflow settlement, expose safe input feedback, and isolate invalid artifact reads. Regeneration uses the existing Workflow-local parent-set operation and its durable receipt. The storage contract continues to use Zotero note and attachment records.

## Decisions

- **Release result resources at the reader boundary.** The result handle removes the staged ZIP through the runtime adapter and then requests empty-directory removal. A reservation with residual content, including the compatibility ownership marker, passes to existing retention. The extraction reader releases its separate reservation in a finalizer. Shared callers inherit the same behavior for success and failure.
- **Keep user feedback at the menu and preparation boundary.** Structured planner results select the menu reason. A shared formatter handles unexpected input-check failures across the menu and preparation alerts. The runtime log retains the exception for diagnosis. Multi-selection still defers workflow-specific reads until invocation.
- **Carry managed-note diagnostics through planning.** Candidate builders consume canonical note facts and skip a note with a typed artifact rejection. Availability and confirmed planning use the same filtering, and Literature Analysis preparation bases its mode on canonical detail. Strict direct managed-note reads and the private migration reader continue to serve diagnostic and recovery callers.
- **Regenerate through the parent-set authority.** Use current managed metadata to identify a unique invalid predecessor. Capture its identity and revision, recheck the target before native writes, and verify the canonical set before retirement. A new record keeps the old note's HTML and attachment relationships available together in Trash. A retirement failure settles the same operation as `repair_required` and preserves the verified canonical output.

## Risks / Trade-offs

- **References to the prior note key.** A regenerated artifact has a new key. The old key remains associated with the recoverable note.
- **Concurrent library edits.** The Broker revalidates target membership and revision before writing and checks the retirement target again before moving it to Trash. A changed target is preserved.
- **Native verification.** Node tests cover planner behavior, Gecko-style error projection, and Broker outcomes with a transaction stub. The native Zotero tests cover real storage and compensation behavior and require a current dev content package.
