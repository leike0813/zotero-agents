## ADDED Requirements

### Requirement: Bound Pi mixed-load event-loop latency
The capacity probe and the release gate SHALL apply the same inclusive event-loop P95 limit of 200 ms to Pi mixed-load exploration and final measurements on both Linux and Windows. Maximum event-loop stall and foreground admission wait with reserved capacity SHALL each remain at most 1000 ms. Peak and settled RSS increments SHALL remain at most 1 GiB and 256 MiB respectively. Missing observations, event loss, starvation, overcapacity and unexplained failures SHALL remain blocking.

#### Scenario: Latency at the limit
- **WHEN** a complete measurement reports an event-loop P95 of 200 ms and meets every other requirement
- **THEN** the latency check passes

#### Scenario: Latency exceeds the limit
- **WHEN** a measurement reports an event-loop P95 of 201 ms
- **THEN** the capacity check fails even if every other measurement passes

#### Scenario: Recheck evidence after a threshold change
- **WHEN** the probe definition changes the latency limit
- **THEN** the gate requires fresh capacity evidence and preserves prior verdicts
