## ADDED Requirements
### Requirement: Bounded operations reads
Operations queries SHALL project structural facts only, isolate unavailable owners and report gaps without loading all transcripts or changing audit retention.

#### Scenario: Bounded operations reads
- **WHEN** one owner has unreadable evidence between two valid owners
- **THEN** both valid histories remain available and completeness is qualified
