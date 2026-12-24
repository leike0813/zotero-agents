## 1. Implementation
- [x] 1.1 Verify SDK clock and repair production bootstrap
- [x] 1.2 Retain classified failure evidence
- [x] 1.3 Project bounded operations and history
- [x] 1.4 Integrate Dashboard views, controls and locales
- [x] 1.5 Link Workspace failures
## 2. Acceptance
- [x] 2.1 Verify regressions, privacy and UI isolation
- [x] 2.2 Verify packaged behavior on Zotero 7, 9 and 10

Windows 7.0.32, 9.0.6 and 10.0.2 each passed the packaged bootstrap clock probe and the separate browser-bundle stream test with a mock provider. The probe loaded bootstrap.js directly from the same production XPI, intercepted registration and script loading, and called the clock in the supplied plugin scope. This does not cover a full installed-plugin session or live account.

XPI SHA-256 `ca5e64df969f94626dd549b4995b52e97b6c64bd1ba919515f57fbb4fd2c503b`.
