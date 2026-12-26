## ADDED Requirements

### Requirement: Transcript failure status uses shared presentation

Transcript failure status SHALL use the shared localized summary rather than a raw failure code in the primary row. Detailed identifiers SHALL remain available through existing details or Dashboard views.

#### Scenario: Model failure arrives after streamed output

- **WHEN** a turn that streamed visible text ends with a failure
- **THEN** the transcript shows the same localized failure summary as the owner status and Dashboard
- **AND** unrelated Workspace regions and the existing transcript scroll position retain their DOM identity

#### Scenario: Details exposes technical identifiers

- **WHEN** the user opens failure details after seeing the primary explanation
- **THEN** the details region exposes only sanitized technical identifiers
- **AND** opening or closing details does not rebuild the transcript or unrelated chrome

### Requirement: Failure updates preserve managed region identity

Failure arrival, detail updates, retry settlement and repeated identical states SHALL update only the affected transcript item, owner status, banner or details region. They SHALL NOT rebuild toolbar, plan, hint, reply, drawers, other chrome or the transcript virtual list. Region signatures SHALL include only visible failure text and open state.

#### Scenario: Repeated failure state does not recreate transcript

- **WHEN** the same owner failure is projected again with unchanged visible text
- **THEN** the transcript window and failure row are not cleared or rebuilt
