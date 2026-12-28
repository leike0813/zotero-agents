# Tasks

## 1. Runtime and recovery

- [x] 1.1 Exercise long turns, legacy continuation, retry evidence and repeated cycles.
- [x] 1.2 Remove count reservations and retain bounded cycle history.
- [x] 1.3 Verify 22 invocations and 105 calls complete and cycle persistence failures stop further dispatch.
- [x] 1.4 Verify an interrupted Skill Run ignores exhausted legacy counters and preserves elapsed execution time.

## 2. Tool batches

- [x] 2.1 Preserve ordered results, conflict handling and whole-batch preflight under bounded concurrency.
- [x] 2.2 Guide models to group independent calls and verify overlapping reads through Conversation.
- [x] 2.3 Verify Web and MCP scheduling against trusted resource and permission boundaries.
- [x] 2.4 Exercise 101 calls in one batch, bounded classification, conflicting claims and ordered results.
- [x] 2.5 Verify independent reads overlap after Skill Run recovery and same-source searches and same-origin fetches overlap.

## 3. Specification verification

- [x] 3.1 Check planning artifacts and validate the change and affected main specs in strict mode.
- [x] 3.2 Replay the deltas on baseline 82db66a1c in isolation and compare the affected requirements with the working specs.
