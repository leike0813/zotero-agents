# Spec Delta: synthesis-workbench-ui

## MODIFIED Requirements

### Requirement: Hosted and offline Workbench builds have separate composition

Hosted Workbench, standalone topic export, standalone topic slides export, and deep-reading graph export SHALL use separate entries. Offline entries SHALL import only their required modules, preserve usable export layouts, and keep consumer asset paths stable. Standard topic export and topic slides export SHALL stay bidirectionally isolated in bundle dependencies and stylesheets, and graph templates SHALL stay synchronized.

#### Scenario: An offline artifact loads without a host

- **WHEN** a topic export, topic slides export, or embedded graph initializes from its supplied envelope
- **THEN** it SHALL render at the available content width using its export layout
- **AND** it SHALL NOT need the complete hosted renderer or a live host bridge.

#### Scenario: Standard topic export and slides export stay bidirectionally isolated

- **WHEN** the offline bundles are built
- **THEN** `standaloneTopicApp.ts` (`topic-export.bundle.js`) SHALL NOT import slide compiler, slide view, or `slides.css` dependencies
- **AND** `standaloneTopicSlidesApp.ts` (`topic-slides-export.bundle.js`) SHALL NOT import `ReaderRegion`, `sections.tsx`, `GraphRegion`, `TimelineIsland`, `EvidenceDrawer`, or hosted Workbench shell modules.
