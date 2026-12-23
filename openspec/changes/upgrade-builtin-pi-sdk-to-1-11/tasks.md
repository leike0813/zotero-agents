# Tasks

- [x] 1.1 Verify both SDK packages resolve exactly to 1.11.0 in manifest and lockfile, and retain the independent model-catalog seed identity.
- [x] 1.2 Verify upgrade and refresh paths preserve profile configuration, bindings, seed/cache and historical selections, including failed refresh recovery.
- [x] 1.3 Verify runtime request preparation, complete normalized messages/tool declarations, usage and project-owned terminal behavior against the supported 1.11.0 API.
- [x] 1.4 Verify cancellation, late results, unknown effects and physical settlement remain governed by existing runtime contracts.
- [x] 1.5 Inspect the built Zotero browser bundle for newly reachable Node/Bun runtime dependencies and run supported browser-host behavior checks.
- [ ] 1.6 Record fresh candidate-bound evidence; retain 1.0.0 results under their historical identity and leave unavailable host evidence missing.

## Local verification

The Windows development runs on Zotero 7.0.32, 9.0.6 and 10.0.1 passed the runner foundation and PI-01 using temporary add-ons and a deterministic provider. The browser bundle and catalog seed checks passed with 1.11.0. These runs do not provide installed-XPI or live-provider evidence.

The npm manifest and lockfile are Synthesis sidecar build inputs. The seven bundled targets carry the previous fingerprint. A prebuild from a pushed revision containing the upgrade is required before packaging and candidate measurements.
