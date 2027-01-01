## 1. Workspace
- [x] 1.1 Separate shared and ACP paths, recover namespace counters and exclude audit files from delivery.
- [x] 1.2 Verify Skill input precedence and update documentation.

## 2. Pi
- [x] 2.1 Update Pi diagnostics, legacy recovery, quota and private paths.

## 3. Verification
- [x] 3.1 Verify focused tests, Zotero Pi and Linux 10 offline WF-01 against the existing v2 fixture.

## Verification

- Node suites passed 774 workspace, ACP, Host and Pi cases and 123 Skill and request cases. The final reader and quota subset passed 238 cases including snapshot preservation under log compaction.
- The current reader verified all 21 ACP and 25 Pi archived preparation snapshots in place.
- Linux Zotero 10.0.5 passed 14 targeted Pi cases and the separately selected literature-analysis initialization case.
- Offline WF-01 run `0ef06347-03b1-46a3-bb8b-92723e7b6f90` passed both selected cases. All 35 managed runs split preparation and ACP files correctly across 46 steps and 20 workflows. The v2 fixture and registry are unchanged.
- TypeScript, ESLint, Prettier and OpenSpec checks passed. The isolated test exception covers stale CLI prebuild and dev feed evidence. No release build or new live capture was performed.
