# Proposal

## Why

Built-in Agent users cannot configure newly released models under built-in providers (such as `minimax-cn` models absent from the upstream catalog snapshot) or non-OpenAI custom endpoints, because model additions are restricted to directory rows, `models.yml` overlays reject non-OpenAI protocols, and custom connections only expose OpenAI dialects. At the same time, the Built-in Agent settings window and Backend Manager lag behind the shared 5-tier design system adopted by Dashboard, Synthesis Workbench, and Assistant Workspace, waste space on compact windows, and allow custom dropdown menus to overflow or clip outside viewport bounds.

## What Changes

- Add card-level custom model declarations (`PiCustomModelDeclaration`) on `PiModelConfiguration` so any non-ChatGPT connection (built-in API-key providers and custom endpoints) can add and edit custom models bound to its connection target without relying on public directory presence, while preserving binding-revision evidence rules and keeping ChatGPT subscriptions discovery-only.
- Extend custom endpoint connections (when API-key authenticated) and `models.yml` declarative overlays to support all four implemented `PiExecutionApi` dialects (`openai-responses`, `openai-completions`, `anthropic-messages`, `google-generative-ai`), while keeping keyless custom connections restricted to `openai-completions` per `PI_API_AUTH_VARIANTS` and allowing YAML/JSON selection in the overlay file picker.
- Refresh the bundled `piModelCatalogSeed.json` snapshot to the latest compatible upstream catalog (`pi-version=1.0.0`, 1600 models across 40 providers).
- Align Built-in Agent settings with `page-chrome.css` 5-tier surfaces and `icons.css` Material Symbols icons, tighten layout density for compact windows (`760x580`) with a collapsible primary navigation rail, and upgrade `Choice` to viewport-clamped `position: fixed` positioning with upward flipping and filtering for long option lists.
- Align Backend Manager with `page-chrome.css` 5-tier surfaces and theme-aware semantic status chips/warnings (fixing dark-mode contrast), while preserving the single-launcher Built-in Agent tab invariant and upgrading shared `CustomSelect` / `CustomMultiSelect` to viewport-clamped `position: fixed` positioning.

## Capabilities

### New Capabilities

(None)

### Modified Capabilities

- `builtin-pi-provider-configuration`: Allow card-level custom model declarations on non-ChatGPT connections, expand custom endpoint dialects and `models.yml` overlays to all four implemented `PiExecutionApi` adapters, and preserve binding/evidence invalidation semantics.
- `zotero-agent-settings-ui`: Align layout, controls, icons, and compact-window navigation with the shared 5-tier design system, enforce viewport-safe `Choice` dropdown positioning, and expose directory/custom model switching and custom model card editing on non-ChatGPT connections.
- `backend-manager-ui`: Align visual surfaces, theme-aware status chips/warnings, and dialog-safe `CustomSelect` viewport positioning with the shared design system while preserving the read-only single-launcher Built-in Agent tab contract.

## Impact

- Domain & wire contracts: `src/shared/piProviderContract.ts`, `src/shared/zoteroAgentSettingsWireContract.ts`, `src/modules/piProviderConfiguration.ts`, `src/modules/piModelCatalog.ts`, `src/modules/workflow/settings/zoteroAgentSettingsPiAccess.ts`, `src/config/piModelCatalogSeed.{json,ts}`.
- Settings & Backend Manager UI: `src/dashboard/zoteroAgentSettingsApp.ts`, `src/dashboard/zoteroAgentSettingsRenderer.ts`, `src/dashboard/components/ZoteroAgentSettings*.{ts,tsx}`, `src/shared/customSelect.tsx`, `addon/content/dashboard/{zotero-agent-settings,backend-manager}.{html,css}`.
- Localization, documentation & tests: `src/modules/workflow/settings/zoteroAgentSettingsLabels.ts`, `typings/i10n.d.ts`, `addon/locale/*/addon.ftl` (11 locales), `docs/components/zotero-agent-settings.md`, and regression suites in `tests/runtime/`, `tests/dashboard/`, `tests/shared/`, and `tests/tooling/`.
