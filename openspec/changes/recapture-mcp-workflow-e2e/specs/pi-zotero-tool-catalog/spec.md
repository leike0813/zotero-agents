## ADDED Requirements

### Requirement: File delivery of review material
The Pi Topic review input tool SHALL support the same optional owner-managed JSON file delivery as Topic context, preserving the existing inline response by default.

#### Scenario: Large review input
- **WHEN** the approved request specifies `delivery=file`
- **THEN** the client receives only the review request parameters, and Pi returns a handle to the complete JSON in the requesting owner's files
- **AND** inline result limits and managed file quotas remain unchanged

### Requirement: Native acquisition receipt arguments
Successful Pi literature ingest and attachment import SHALL project the gateway's canonical argument digest as `receipt.argumentDigest` together with the Host-assigned operation ID. Approval continuation SHALL preserve the same argument binding.

#### Scenario: Native write completes after approval
- **WHEN** a native ingest or attachment call commits or confirms an unchanged outcome
- **THEN** its projected digest matches the gateway receipt and its operation ID matches the durable domain receipt
- **AND** the model cannot supply either identity in the mutation input
