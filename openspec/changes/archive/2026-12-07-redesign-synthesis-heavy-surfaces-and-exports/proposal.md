# Proposal: Redesign Synthesis Heavy Surfaces and Offline Exports

## Why

After Phase 1 (`redesign-workspace-shell-and-synthesis-chrome`) establishes the unified shell and surface foundation and Phase 2 (`redesign-synthesis-core-surfaces`) modernizes the four daily overview/discovery surfaces, the five highest-complexity surfaces in Synthesis Workbench still retain legacy visual density and inconsistent control hierarchy:

1. **Topic Detail & Artifact Reader (`ReaderRegion`, `sections.tsx`, `ArtifactReader`, `EvidenceDrawer`, `DigestModal`, `TimelineIsland`)**: A 9-section structured research workbench with `markdown-it` + `KaTeX` rendering, interactive timeline, resizable Evidence Explorer, concept overlays, digest modal with representative images, and standalone topic HTML export.
2. **Citation Graph (`GraphRegion`, `sigmaIsland.ts`)**: A persistent Sigma.js + Graphology WebGL surface whose chrome controls, cache/layout rebuild actions, combined legend, and inspector drawer need low-noise visual alignment without ever recreating or destabilizing the WebGL host container.
3. **Index / Registry (`RegistryRegion`, `RegistryTables`, `CanonicalRevisionWorkbench`, `IndexReviewDrawer`)**: Combines cold-open paged/LRU virtualized parent + expanded-reference rows, 4-artifact + 5-star rating cells, 6-state referenced binding filters, a 1,701-line canonical reference revision workbench, and an inline review drawer.
4. **Tags (`TagsRegion`) & Review Center (`ReviewCenterRegion`, `ReviewTargetPicker`)**: Dense governance workbenches with measured windowed tables, inline editing/validation, staged bulk workflows, bounded import conflict preview, and a queued multi-action batch decision engine (`Queue -> Apply Pending / Clear Pending`) with anchored manual target picking.

Isolating these heavy state-machine surfaces and both standalone offline export hosts (`standaloneTopicExport`, `standaloneGraphOnly`) into Phase 3 ensures every complex state machine, virtualized measurement loop, WebGL lifecycle invariant, and offline HTML export is preserved verbatim while receiving cohesive low-noise layout, typography, and anti-squeeze ergonomics.

## What Changes

- **Topic Detail Reader & Artifact Reader (`src/synthesis/components/reader/*`, `addon/content/shared/topicTimeline.css`)**:
  - Preserve `.zs-back-link` as the first item in the fixed panel header and keep originating-tab highlight intact; refine the research workbench visual hierarchy across vertical section navigation (`overview`, `taxonomy`, `claims`, `compare` / improvement dimensions, `future_directions`, `coverage`, `references`, `discovery`, `report`, plus `citation_graph` in standalone topic export), `markdown-it` + `KaTeX` reading prose and outline rail, full-height resizable `EvidenceDrawer`, high-contrast bottom `TimelineIsland` (preserving pin contrast, baseline alignment, and time coordinates below baseline), concept overlay popovers, and `DigestModal` (preserving representative image rendering and stale/unavailable states).
- **Citation Graph (`src/synthesis/components/graph/{GraphRegion,sigmaIsland,graphModel}.ts[x]`)**:
  - Keep the persistent WebGL canvas container untouched inside `[data-role="synthesis-main"]` (`inert` + `visibility: hidden` when inactive; zero Sigma teardown or camera loss on chrome updates or tab switches).
  - Refine the top filter/search toolbar (explicit `Search` submit / `Clear` reset), separate `Cache Rebuild` / `Incremental Refresh` vs `Layout Rebuild` action hierarchy, continuation-page loading indicator, floating zoom & layout controls, combined size/halo/direction legend, and sleek right inspector drawer (preserving hidden-target citation evidence and Open Zotero Item actions).
- **Index / Registry (`src/synthesis/components/registry/{RegistryRegion,RegistryTables,controls,CanonicalRevisionWorkbench,IndexReviewDrawer}.tsx`)**:
  - Standardize the fixed `.zs-panel-header`, scope tabs (`all` / `library` / `referenced`), coverage & 6-state binding filter bar, sidecar cache badge + explicit refresh/advanced-matching controls, anti-squeeze virtualized table headers (preserving shared 4-artifact icons, 5-star shared rating cells, expanded reference alignment, and visible-row anchor stability across paging/expansion), and the fixed bottom icon pagination bar (first/prev/next/last + numeric jump).
  - Apply matching low-noise chrome, anti-squeeze columns, and clear staged-queue styling to `CanonicalRevisionWorkbench` (preserving alphabetical jump bar, windowed rows, multi-select merge picker, pending queue, and edit/compare drawer) and `IndexReviewDrawer` (preserving shared decision queue behavior).
- **Tags (`src/synthesis/components/TagsRegion.tsx`)**:
  - Refine the fixed `.zs-panel-header` with segmented `Controlled Vocabulary` / `Staged Inbox` switcher, compact/comfortable density toggle, facet filter bar, anti-squeeze measured windowed tables (`.tags-table-wrap`), inline edit & validation warning states, expandable row metadata, staged bulk promote/discard/clear toolbar, vocabulary validate/export/bootstrapper controls, and bounded (`max-height: 45%`) conflict-preview import panel.
- **Review Center (`src/synthesis/components/reviewCenter/{ReviewCenterRegion,ReviewTargetPicker}.tsx`)**:
  - Refine the 3-domain (`Reference Match` / `Concepts` / `Topic Graph`) review workbench with clear pending-decision queue bar (`Queue` -> `Apply Pending` / `Clear Pending`), crisp non-wrapping badges and action groups for all 6 reference decision actions (including `reverse_accept` and `manual_target`), anchored `ReviewTargetPicker` overlay styling, cluster canonical merge evidence cards, and preserved `open` / `accepted` / `all` terminal filter semantics.
- **Standalone Offline Exports Parity (`src/synthesis/standaloneTopicApp.ts`, `src/synthesis/standaloneGraphApp.ts`)**:
  - Verify and style both `standaloneTopicExport` and `standaloneGraphOnly` builds so they render cleanly in light and dark modes under the updated `--syn-*` / `--zs-*` foundation without importing hosted shell/chrome modules or breaking interactive graph, timeline, reader, or digest modals.

### Non-goals

- No changes to wire contracts (`src/shared/synthesisWorkbenchWireContract.ts`), Index session LRU / 25-source scanning / 100-row pagination semantics, Sigma projection/visibility topology rules, Windows D3D11 protection, or review queue persistence/submission semantics.
- No simplification of Review Center from queued batch decisions into direct one-click mutations, and no removal of `CanonicalRevisionWorkbench`, `IndexReviewDrawer`, `referenced` scope view, `TagsRegion` bulk/import flows, or any structured Reader section.
- No merging of hosted and standalone export entrypoints or leaking hosted chrome into offline HTML bundles.

## Capabilities

### New Capabilities

_(None — all requirements refine existing Synthesis Workbench and Topic Detail UI capabilities.)_

### Modified Capabilities

- `synthesis-workbench-ui`: Refine visual hierarchy, low-noise chrome, and anti-squeeze ergonomics across Citation Graph, Index/Registry (including `CanonicalRevisionWorkbench` and `IndexReviewDrawer`), Tags, Review Center, and standalone offline exports while strictly preserving persistent WebGL mounts, measured windowed virtualization, Index LRU/paging anchors, queued batch review workflows, and standalone export isolation.
- `topic-synthesis-detail-ui`: Refine Topic Detail reading typography, structured section navigation, resizable Evidence Explorer, timeline presentation, and Digest Modal styling while preserving all structured review sections, improvement dimensions, representative image rendering, and offline topic export parity.

## Impact

- **Components**: `src/synthesis/components/reader/*`, `src/synthesis/components/graph/*`, `src/synthesis/components/registry/*`, `src/synthesis/components/TagsRegion.tsx`, `src/synthesis/components/reviewCenter/*`, `src/synthesis/standaloneTopicApp.ts`, `src/synthesis/standaloneGraphApp.ts`.
- **Styles**: `addon/content/synthesis/styles.css` (Reader, Graph, Registry/CanonicalRevision, Tags, Review Center, Standalone sections), `addon/content/shared/topicTimeline.css` (only token-aligned polish if needed), and coordinated UI revision bump in `addon/content/synthesis/index.html`.
- **Localization**: Any additive UI labels (only if required) added atomically to `src/synthesisWorkbenchI18n.ts` and all 11 `addon/locale/*/addon.ftl` files.
- **Tests & Docs**: `tests/synthesis/{125,256,257,258,259,260,286,287-synthesis-readonly-topic}.test.ts`, `tests/synthesis/153-synthesis-index-harness.test.ts`, `npm run test:node:ui:harness`, `npm run test:zotero:ui`, and `docs/synthesis-layer/workbench-ui.md`.
