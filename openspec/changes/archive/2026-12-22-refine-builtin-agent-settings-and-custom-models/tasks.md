# Tasks

## 1. Provider Configuration, Overlay, and Catalog Seed

- [x] 1.1 Extend `PiModelConfiguration` and wire contracts with optional `PiCustomModelDeclaration` (`src/shared/piProviderContract.ts`, `src/shared/zoteroAgentSettingsWireContract.ts`).
- [x] 1.2 Implement card-level custom model normalization, target binding, capability-aware `binding.revision` updates, and ChatGPT rejection in `src/modules/piProviderConfiguration.ts`.
- [x] 1.3 Support all four `PI_SUPPORTED_CATALOG_APIS` in `normalizePiModelOverlay` (`src/modules/piModelCatalog.ts`) and accept YAML/JSON filters plus `customModel` projection/upsert in `src/modules/workflow/settings/zoteroAgentSettingsPiAccess.ts`.
- [x] 1.4 Refresh `src/config/piModelCatalogSeed.json` and `src/config/piModelCatalogSeed.ts` from the compatible upstream snapshot (`pi-version=1.0.0`) and verify with `scripts/pi-model-catalog.ts check-seed`.

## 2. Built-in Agent Settings Controls, Custom Models, and Design System Alignment

- [x] 2.1 Upgrade `Choice` (`src/dashboard/components/ZoteroAgentSettingsControls.tsx`) to viewport-clamped `position: fixed` positioning with upward flipping, scroll/resize sync, and filtering for long option lists while keeping options inside `.zs-choice`.
- [x] 2.2 Add directory/custom model switching in `ModelPickerDialog`, custom model editing modal, `Custom` card badge/action, and all four execution APIs for keyed custom connections (`src/dashboard/zoteroAgentSettingsApp.ts`, `ZoteroAgentSettingsView.ts`, `ZoteroAgentSettingsDialogRegion.tsx`, `ZoteroAgentSettingsWorkbenchRegion.tsx`).
- [x] 2.3 Align Built-in Agent settings with `page-chrome.css` 5-tier surfaces, `icons.css` Material Symbols, compact spacing, and a collapsible primary navigation rail (`addon/content/dashboard/zotero-agent-settings.{html,css}`, `ZoteroAgentSettingsShell.tsx`, `zoteroAgentSettingsRenderer.ts`).

## 3. Backend Manager Alignment and Shared Dropdown Hardening

- [x] 3.1 Link `page-chrome.css` into `addon/content/dashboard/backend-manager.html` and rewrite `addon/content/dashboard/backend-manager.css` using 5-tier surface tokens, theme-aware status chips/warnings, and pure-CSS centering for the single-launcher Built-in Agent tab.
- [x] 3.2 Upgrade `CustomSelect` and `CustomMultiSelect` (`src/shared/customSelect.tsx`) to viewport-clamped `position: fixed` positioning when real trigger geometry is present.

## 4. Localization, Documentation, and Verification

- [x] 4.1 Register new label keys in `zoteroAgentSettingsLabels.ts`, `typings/i10n.d.ts`, and all 11 locale `addon/locale/*/addon.ftl` files; update `docs/components/zotero-agent-settings.md`.
- [x] 4.2 Add unit and regression tests in `tests/runtime/242-pi-provider-configuration.test.ts`, `tests/runtime/243-pi-model-catalog.test.ts`, and `tests/dashboard/254-zotero-agent-settings.test.ts`, and verify Mocha (163 passing), TypeScript (4 configs), `check:localization-governance`, `check-seed`, and `lint:check`.
- [x] 4.3 Run installed-Zotero UI verification (`npm run test:zotero:ui`) and manual visual review at normal (`1120x760`) and compact (`760x580`) sizes in light/dark themes.

## Workflow follow-up

- Sync and archive this change (`openspec-sync-specs` / `openspec-archive-change`) once installed-Zotero verification is completed and reviewed.
