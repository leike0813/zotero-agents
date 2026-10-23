# Spec Delta

## ADDED Requirements

### Requirement: Late physical evidence failures retain owner holds

Owner callbacks SHALL propagate failures to persist required late tool settlement evidence. The Gateway SHALL retain an unknown physical hold when canonical evidence cannot be committed.

#### Scenario: Tool settles after cancellation while history is unwritable
- **WHEN** the executor settles after logical cancellation and its canonical evidence write fails
- **THEN** physical capacity remains occupied with unknown settlement until recovery establishes durable evidence

### Requirement: Default transcript pages retain the newest visible suffix

An omitted page cursor SHALL select the newest visible records that fit both count and byte bounds, returned in chronological order. Explicit cursors SHALL retain forward paging semantics and expose continuation without gaps.

#### Scenario: Byte bound is reached before count bound
- **WHEN** the requested tail includes more bytes than a page permits
- **THEN** the page includes the newest visible entry and its cursor identifies the returned suffix

### Requirement: Unsuccessful partial assistant output survives reload

Visible assistant output from an unsuccessful invocation SHALL persist as incomplete-visible history with stable identity when canonical storage is writable. It SHALL remain excluded from normal model context and SHALL NOT authorize an incomplete tool batch.

#### Scenario: Stream fails after text arrives
- **WHEN** an invocation fails, times out or is canceled after visible text
- **THEN** reloading the owner retains the partial text as incomplete-visible and no uncompleted tool batch executes
