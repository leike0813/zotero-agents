# Spec Delta: synthesis-tab-ui

## MODIFIED Requirements

### Requirement: Standalone Synthesis topic export mode

Standalone topic exports SHALL use an independent entry that renders from an embedded export envelope, reuses the required reader and graph modules, and does not require the complete hosted Workbench renderer or a live Zotero host bridge. Standard standalone Topic HTML exports SHALL exclude Slides mode controls, slide compiler/view code, and slide stylesheets.

#### Scenario: Standalone boot uses embedded data

- **GIVEN** a generated HTML file defines a valid Synthesis topic export envelope
- **WHEN** the standalone topic export entry starts
- **THEN** it renders Topic Details from the embedded snapshot and topic detail
- **AND** it does not send the normal host `ready` action
- **AND** it does not request data from Zotero or Synthesis storage
- **AND** it does not mount Slides mode controls or slide presentation assets.

#### Scenario: Embedded digest artifacts are available offline

- **GIVEN** the export envelope contains resolved digest artifacts for the topic source papers
- **WHEN** a user opens a digest link in the standalone HTML
- **THEN** the digest modal renders from the embedded digest payload
- **AND** missing or failed digest payloads show an unavailable local state without host calls.

#### Scenario: Topic citation subgraph is a readonly Topic Details tab

- **GIVEN** the export envelope contains a topic-scoped citation graph snapshot
- **WHEN** a user opens the Citation Graph tab in the standalone HTML
- **THEN** the graph uses the same visual node and edge rendering as the Workbench graph
- **AND** the embedded graph data is limited to the current topic citation subgraph, not the global graph or other topic subgraphs
- **AND** pan, zoom, hover neighborhood, and selection drawer interactions remain available
- **AND** role, node-kind, low-signal, and layout controls remain available offline
- **AND** topic scope controls are not shown
- **AND** graph search and graph-return controls are not shown
- **AND** graph cache rebuild, refresh, redraw layout, and other host-mutating controls are not shown.

## ADDED Requirements

### Requirement: Standalone Synthesis topic slides export mode

The Synthesis Workbench host SHALL provide an `exportTopicSlidesHtml` command that exports a self-contained offline slides HTML file (`*-topic-slides.html`). The export SHALL boot offline from its dedicated slides envelope with embedded topic detail, concepts, digests, and localized messages, and SHALL exclude tabbed reader modules, timeline island, evidence sidebar, and citation graph code.

#### Scenario: User invokes Export Slides from hosted Topic Detail

- **GIVEN** a structured topic is open in hosted Synthesis Workbench
- **WHEN** the user activates the `Export Slides` toolbar action
- **THEN** the web panel SHALL dispatch the host command `exportTopicSlidesHtml` with the active `topicId`
- **AND** the host SHALL prompt for a save destination with a sanitized `*-topic-slides.html` filename before reading and writing the offline HTML artifact
- **AND** cancelling the file picker SHALL abort export without writing a file or showing an error.

#### Scenario: Standalone slides export boots offline with full slide interactions

- **GIVEN** an exported `*-topic-slides.html` file containing a valid `SynthesisWorkbenchTopicSlidesExportEnvelope`
- **WHEN** the user opens the file without a Zotero host bridge
- **THEN** the standalone slides entry SHALL render the compiled 16:9 slide deck directly from the embedded envelope and localized messages
- **AND** clicking any paper reference or slide-scoped evidence row SHALL open `DigestModal` using embedded digest payloads (or show a local unavailable state if missing) without host calls
- **AND** full report reading with concept popovers, slide overview, and print/PDF export SHALL remain functional offline
- **AND** host-only actions (such as Zotero item navigation, topic update, or candidate mutation) SHALL remain disabled or omitted
- **AND** the exported HTML SHALL NOT include standard tabbed Topic Detail reader tabs, `TopicTimelineIsland`, `EvidenceDrawer`, or `GraphRegion` citation graph bundles.

#### Scenario: Slides mode and export controls are localized across supported locales

- **WHEN** hosted Topic Detail or standalone Topic Slides export renders mode switching, Export Slides actions, or slide presentation controls
- **THEN** all fixed UI strings SHALL resolve through the Synthesis Workbench i18n dictionary and all supported `addon/locale/*/addon.ftl` locale files with English fallbacks
- **AND** user and generated research content inside slides SHALL remain untranslated in its source language.
