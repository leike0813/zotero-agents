# Design

## Context

See `proposal.md` for motivation and scope. Built-in Agent settings (`src/dashboard/zoteroAgentSettingsApp.ts`, `src/modules/workflow/settings/zoteroAgentSettingsPiAccess.ts`) and Backend Manager (`src/dashboard/components/BackendManagerRegion.tsx`) are hosted inside Zotero dialog iframes where native `<select>` popups cannot open and Zotero's host `--material-background` collapses legacy `--zs-panel` / `--zs-panel-alt` tokens onto a flat plane. Meanwhile, Dashboard, Synthesis Workbench, and Assistant Workspace already share a 5-tier surface hierarchy in `addon/content/shared/page-chrome.css` and Material Symbols icons in `addon/content/shared/icons.css`.

On the model configuration side, `PiModelConfiguration` cards persist target-scoped `binding.model` descriptions and `piModelConfigurationBindingIdentity()` governs model-test evidence validity. Previously, `resolveCard()` could only resolve models present in the catalog or previously retained from it, `normalizePiModelOverlay()` rejected non-OpenAI dialects, and the custom connection form narrowed dialects to OpenAI only despite `piProviderExecution.ts` already implementing `anthropic-messages` and `google-generative-ai`.

## Goals / Non-Goals

**Goals:**

- Persist explicit custom model declarations per card (`PiModelConfiguration.customModel`) so built-in API-key providers and custom endpoints can configure arbitrary models without polluting or coupling to the global public catalog or read-only `models.yml` overlay.
- Reuse `PI_SUPPORTED_CATALOG_APIS` and `PI_API_AUTH_VARIANTS` as single sources of truth across custom endpoint forms, `models.yml` overlay normalization, and execution admission.
- Align both Built-in Agent settings and Backend Manager with `page-chrome.css` 5-tier surfaces, dark-mode semantic badges/warnings, compact spacing, and viewport-clamped dropdown positioning without breaking existing host UI invariants.

**Non-Goals:**

- Allowing manual custom models on ChatGPT subscription connections (which remain strictly scoped to registration discovery).
- Changing the page taxonomy, default-purpose inheritance rules, credential encryption boundaries, or Backend Manager's single-launcher Built-in Agent tab contract.
- Performing automatic upstream seed updates during ordinary plugin builds.

## Decisions

### 1. Card-level `PiCustomModelDeclaration` over a global user-editable catalog
- **Choice**: Store optional `customModel` directly on `PiModelConfiguration` and synthesize a target-bound `PiCatalogModel` inside `piProviderConfiguration.ts` (`customCatalogModelOf` + `effectiveModel`).
- **Rationale**: Keeps custom models scoped to the owning connection (works uniformly for built-in providers like `minimax-cn` and arbitrary custom endpoints), survives public catalog refreshes/rollbacks and overlay removal, and automatically follows connection target edits while bumping `binding.revision` on capability edits (preserving evidence on display-name-only edits).
- **Alternative considered**: Writing UI-added custom models into the `piModelCatalog.ts` overlay store. Rejected because importing/removing external `models.yml` files would collide with UI-authored entries and custom endpoints have no unique provider key in the global directory.

### 2. Fixed viewport positioning inside existing DOM subtrees for `Choice` and `CustomSelect`
- **Choice**: Keep listbox menus rendered inside `.zs-choice` and `.custom-select`, but calculate viewport-clamped `position: fixed` coordinates (`top`/`bottom`, `left`, `minWidth`, `maxWidth`, `maxHeight`) on open, resize, and ancestor scroll.
- **Rationale**: Escapes `overflow: auto/hidden` clipping in dialogs and panels and flips upward near the bottom edge, while preserving DOM-tree queries required by installed-Zotero UI tests (e.g., `providerChoice.querySelector('[role="option"]')`) and keyboard focus behavior.
- **Alternative considered**: Rendering dropdowns into a `document.body` portal. Rejected because existing Zotero UI tests query options within the trigger's ancestor container.

### 3. Single-source 4-dialect admission and `models.yml` overlay alignment
- **Choice**: Drive custom endpoint dialect options from all four `PiExecutionApi` values filtered by `PI_API_AUTH_VARIANTS`, preserve existing non-OpenAI dialects when editing a custom connection, and validate `models.yml` overlays against `PI_SUPPORTED_CATALOG_APIS` with YAML/JSON file picker filters.
- **Rationale**: Eliminates drift between what `piProviderExecution.ts` executes and what configuration forms/overlays admit.

### 4. Shared 5-tier design system and compact-window ergonomics
- **Choice**: Adopt `page-chrome.css` 5-tier surface tokens (`--zs-canvas`, `--zs-sidebar`, `--zs-surface`, `--zs-surface-elev`, `--zs-surface-warm`) and `icons.css` in Built-in Agent settings, add an opt-in collapsible primary navigation rail (`176px` ↔ `52px`, expanded by default), tighten padding/gaps, and link `page-chrome.css` into Backend Manager while replacing hardcoded light-mode status chip and warning colors.
- **Rationale**: Matches Dashboard, Synthesis Workbench, and Assistant Workspace across light/dark themes and preserves `278-pi-provider-configuration.zotero.test.ts` invariants (single `.zs-content-body`, side-by-side workbench columns at `760x580`, single launcher button in Backend Manager's Built-in Agent tab).

## Risks / Trade-offs

- **Ancestor CSS `transform` breaks `position: fixed`** → Ensure modal and page chrome containers in `zotero-agent-settings.css` and `backend-manager.css` avoid `transform` / `filter` / `backdrop-filter`.
- **Custom model capabilities are user-declared rather than upstream-verified** → Enforce strict positive integer validation for `contextWindow` / `maxTokens`, mandatory `"text"` input, and explicit reasoning levels; invalidate test evidence whenever capabilities change so users re-verify via explicit model test.
- **Installed-Zotero visual verification pending** → Automated Node/jsdom suites (163 passing) verify behavior, localization, and layout logic, while real-host visual/compact-window checks remain tracked for `npm run test:zotero:ui` before archival.
