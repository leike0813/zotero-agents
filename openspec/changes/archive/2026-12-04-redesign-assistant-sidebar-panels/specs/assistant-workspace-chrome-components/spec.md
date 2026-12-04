# Spec Delta

## ADDED Requirements

### Requirement: Portal popovers are region-local, Gecko-115-compatible, and lazy-mounted

Shared compact popovers in Assistant chrome regions SHALL mount into `document.body` via Preact portals only while open, using Gecko 115–safe viewport-clamped positioning. Open state and coordinates SHALL stay region-local outside panel DTOs and sibling signatures. Global dismissal and single-RAF repositioning listeners SHALL bind only while open and detach immediately on close, disablement, owner switch, or unmount; opening one popover SHALL close any previous one.

#### Scenario: Closed popover mounts zero portal DOM and zero global listeners

- **GIVEN** a chrome region renders a compact trigger for a portal popover in its closed state
- **WHEN** the region mounts or receives unrelated updates
- **THEN** no popover menu DOM exists in `document.body`
- **AND** no document-level dismissal or window resize/scroll listeners are active for that popover.

#### Scenario: Opening a popover clamps within short or narrow sidebars

- **GIVEN** an Assistant child panel has a short or narrow viewport
- **WHEN** the user activates a bottom-composer or top-chrome popover trigger
- **THEN** the popover opens toward the side with greater available space (upward from the composer, downward from the header) and clamps horizontally and vertically within the viewport bounds
- **AND** pressing `Escape`, clicking outside, or switching the selected owner closes the popover and cleans up its listeners.

#### Scenario: Popover interaction preserves sibling regions and transcript identity

- **GIVEN** managed chrome regions and transcript rows are mounted for the selected owner
- **WHEN** the user opens, filters, or closes a header or composer popover without changing another region's visible props
- **THEN** every sibling managed region and transcript row SHALL keep its exact DOM node identity.
