# Tasks

- [x] 1.1 Verify both SDK packages resolve exactly to 1.11.0 in manifest and lockfile, and retain the independent model-catalog seed identity.
- [x] 1.2 Verify upgrade and refresh paths preserve profile configuration, bindings, seed/cache and historical selections, including failed refresh recovery.
- [x] 1.3 Verify runtime request preparation, complete normalized messages/tool declarations, usage and project-owned terminal behavior against the supported 1.11.0 API.
- [x] 1.4 Verify cancellation, late results, unknown effects and physical settlement remain governed by existing runtime contracts.
- [x] 1.5 Inspect the built Zotero browser bundle for newly reachable Node/Bun runtime dependencies and run supported browser-host behavior checks.
- [x] 1.6 Record fresh candidate-bound evidence; retain 1.0.0 results under their historical identity and leave unavailable host evidence missing.

## Local verification

The Windows development runs on Zotero 7.0.32, 9.0.6 and 10.0.1 passed the runner foundation and PI-01 using temporary add-ons and a deterministic provider. The browser bundle and catalog seed checks passed with 1.11.0. These runs do not provide installed-XPI or live-provider evidence.

On 2026-12-25 the development source committed as `085f40ba610099c46cdce514dc991080510f4aeb` used Pi core/ai 1.11.0. The isolated production build made before commit produced version 0.10.0, XPI SHA-256 `14b6c6957f1654ebe7a8921bf83b7d0a37459d35dce2047f0caf27f1c0124ad4`. All seven Synthesis bundles, the browser bundle guard and four TypeScript configurations passed. The targeted Node run passed 1,183 cases. Separate temporary add-on runs in Zotero 10.0.2 on Windows covered both owners, turn preparation, native tools, rejected delegation and recovery. No 1.0.0 receipts were reassigned. The build is development evidence only. Clean installed-XPI, upgrade, Linux and load certification remain missing.
