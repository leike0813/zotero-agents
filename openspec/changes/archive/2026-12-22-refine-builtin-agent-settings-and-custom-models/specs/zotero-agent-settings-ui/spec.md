## ADDED Requirements

### Requirement: Settings chrome aligns with the shared design system and keeps dropdowns in bounds

Settings surfaces, controls, and icons SHALL use the shared `page-chrome.css` 5-tier surface tokens and `icons.css` Material Symbols, with compact spacing and a collapsible primary navigation rail. Self-drawn `Choice` menus SHALL use viewport-clamped `position: fixed` positioning with upward flipping, horizontal clamping, and filtering for long option lists while keeping options inside the `.zs-choice` DOM subtree.

#### Scenario: Compact window uses collapsible navigation without losing layout invariants
- **WHEN** the user views settings at compact (`760x580`) size or toggles the primary navigation rail
- **THEN** the single main content scroller, fixed header/nav, purpose summary, and side-by-side workbench columns remain intact

#### Scenario: Choice dropdown opens near viewport edge or inside a scrolled container
- **WHEN** a user opens a `Choice` menu near the bottom or right edge of the window or inside a scrollable dialog or panel
- **THEN** the menu flips upward when below-space is insufficient, clamps horizontally within viewport bounds, escapes ancestor `overflow` clipping, and keeps its options queryable inside `.zs-choice`

## MODIFIED Requirements

### Requirement: Approved page responsibilities remain distinct

The interface SHALL provide onboarding, a model connection/workbench page, separate MCP and search pages, and catalog/maintenance. Defaults SHALL be actions on model cards rather than a separate page. Conversation model picking and configuration-free web fetching SHALL remain outside this interface. Revision 7 SHALL constrain navigation, information hierarchy and action flow while adapting visual surfaces and spacing to the shared design system.

#### Scenario: User configures MCP and search
- **WHEN** the user navigates between MCP and search
- **THEN** each has its own left-navigation entry and page, and onboarding offers separate entry actions

#### Scenario: Implementation adapts to host theme
- **WHEN** visual details change for theme, sizing or accessibility
- **THEN** page responsibilities, hierarchy and action sequence remain consistent with the approved fixed prototype

### Requirement: One connection supports separate model cards

A saved connection SHALL reuse one authentication binding for multiple model cards exposing options, availability, default purposes, and test results. Missing specialized defaults SHALL inherit general; absent title selection SHALL disable provider titles. Removal effects SHALL show before confirmation. Non-ChatGPT connections SHALL support adding and editing custom model cards alongside directory models, marked with a custom badge.

#### Scenario: Two models share a provider key
- **WHEN** the user adds two models under a saved connection
- **THEN** no second key entry is requested and options, purposes and test results remain independently attributable to each model

#### Scenario: A default model is removed
- **WHEN** a confirmed removal affects general, specialized or title purposes
- **THEN** affected general use becomes unset, specialized use returns to general inheritance and title use disables, without selecting an arbitrary replacement

#### Scenario: User adds and edits a custom model under a built-in provider connection
- **WHEN** the user opens Add Model on a built-in API-key or custom connection, switches to the Custom model tab, submits a model ID and explicit capabilities, and later clicks Edit on the saved card
- **THEN** the settings page dispatches `pi-upsert-model` with `customModel` on creation and with `configurationId` plus updated `customModel` on edit, while keeping ChatGPT connections restricted to account-discovered models
