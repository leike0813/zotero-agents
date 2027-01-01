# Design

## Context

WF-01 drives real Zotero workflows but its ACP fixture ends with assistant JSON. Managed execution requires an accepted Host receipt. Pi projects the same operations in process.

## Goals / Non-Goals

Use independent OpenCode and Pi captures from the same read-only dev library snapshot. Import metadata and PDFs into disposable profiles. Keep the source database outside both runs. Preserve business state checks and the isolated family lifecycle. No publication or new runner.

## Decisions

Bind backend and actual model before invoking a workflow. Keep the model peer external to Host acceptance. Observe assignment, delivery and final apply separately. A stopped run retains its evidence and can resume only with its own isolated state. Keep private evidence outside the repository. Publish only reviewed structural expectations.

## Risks / Trade-offs

Use the selected provider and raw model ID recorded by the Host. Treat
model-generated provenance as informational, including when it is empty.

Only a managed step with required Zotero Host access can request the
registered primary Python gate. The approved invocation selects a fixed
entry point and action. The Host uses isolated Python with the verified
package scripts directory for sibling imports. The working directory stays
outside Python's module search path. Ordinary shell processes have no bridge
environment. Use a process-local credential valid for at most 15 minutes and
revoke it on settlement. Keep the task ID stable for owned export recovery.
The server limits access to local calls on the gate's capability list and
owner-checked export downloads and receipts. The original workflow
submission, approval and writeback paths remain independent.

Freeze the complete native arguments before each Pi ingest or attachment operation. Keep the caller-supplied ID out of Pi. The gateway already binds its canonical argument digest at admission, so the native result can carry that digest with the Host's operation ID. The gate checks the unchanged file and digest, and stores the ID on the recorded action without changing the preparation. A mutable workspace alone cannot establish provenance. WF-01 independently matches the ledger to the owner's gateway and domain receipts. Client-preallocated operations continue to require exact ID equality.

Model choices vary. Check ownership, readable artifacts and idempotence instead of prose. Keep credentials out of fixtures and clean up the test configuration. A source-only dev rehearsal cannot validate released packages.
