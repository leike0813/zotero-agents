## MODIFIED Requirements

### Requirement: Whole-run LoopGuard prevents bounded repeated dispatch

Runtime execution SHALL stop with `agent_loop_limit_exceeded` only when a deterministic tool cycle of length one through five repeats five consecutive times. The Runtime SHALL preserve cycle history across Skill Run waits, interruptions and continuation. Model invocations and tool attempts SHALL have no count limit.

#### Scenario: Resume reaches a previous run limit

- **WHEN** a recovered run has legacy counters at the former limits and no repeated cycle
- **THEN** the counters do not prevent further model or tool dispatch

#### Scenario: Repeated cycle survives a wait

- **WHEN** a run repeats a tool sequence four times and repeats it again after continuation
- **THEN** the Runtime stops before dispatching another model request

#### Scenario: A batch exceeds the remaining tool budget

- **WHEN** a valid batch exceeds a legacy tool allowance
- **THEN** the Runtime submits the batch for normal Gateway admission without reserving attempts

#### Scenario: Cycle history cannot be saved

- **WHEN** the owner fails to persist the executed batch fingerprint
- **THEN** the turn fails with `persistence_failed` before another model request
