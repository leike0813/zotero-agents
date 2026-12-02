## Host

- [x] 1.1 Add bounded streaming request and response admission, deadlines, disk and archive budgets.
- [x] 1.2 Bind inputs and durable uploaded files to live execution authority and integrate managed result custody.
- [x] 1.3 Supply trusted run connections independently of the optional CLI.

## Python

- [x] 2.1 Ship one standard-library REST client with safe local materialization and export reconciliation.
- [x] 2.2 Migrate collection and research-bundle stages and their production entry-point tests.
- [x] 2.3 Migrate deep-reading and all topic-synthesis stages, generated packages and tests.

## Verification

- [x] 3.1 Verify scoped transfers, recovery, CLI-free Python behavior, package parity, TypeScript and strict specs.
- [ ] 3.2 Verify an isolated real Zotero-to-Python materialization and record actual platform and ZIP64 coverage.

### Verification evidence

- Linux Node exercised scoped socket uploads larger than 16 MiB, receipt recovery, version-bound pagination and a small ZIP64 deflate archive. Python exercised scoped loopback REST, interrupted exports, and ZIP64 headers. The seven shipped copies of the REST client match the shared source.
- Workflow seam tests cover independent credentials for consecutive SkillRunner steps, terminal revocation, cancellation before dispatch and rejection of unbound credentials. The broader runtime and SkillRunner suites have baseline failures in the ACP preset list and Windows deployment path fixtures on Linux, reproduced against the unchanged HEAD.
- The isolated Zotero SL-01 case invokes the installed deep-reading package's Python client with a scoped task connection. Per the user's decision, run SL-01 after mainline integration with matching prebuilds, XPI and content package. Build preflight found that the published dev content feed differs from the local generated package.
- Windows, macOS, remote-host operation and multi-GiB ZIP64 extraction on real Zotero remain unverified.
