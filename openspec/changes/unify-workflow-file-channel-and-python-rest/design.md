## Context

The existing 16 MiB upload buffers the body. The execution core owns business acceptance. Four Python producer groups duplicate CLI invocation and some suspend at a download hint.

## Decisions

Use the existing server and Host-issued execution scope. Transfer receipts refer to immutable bytes and do not settle a workflow. Pin input content and verify length and digest before client promotion. Reserve disk for transfer, expansion and old targets, keep 1 GiB free, bound waiters and release only after I/O settles. Retain unresolved effects and approved consumer leases.

Package one standard-library REST implementation beside each affected runtime. Consume the Host capability envelope, bind cached materials to their input version, and query original export operations on ambiguous delivery. Keep authorization issuance and revocation usable without CLI installation. Preserve package-owned apply, user content, API task history and independent CLI operations.

## Acceptance

Use existing Node shards and real Python stages with a scoped loopback peer, plus the existing isolated Zotero System E2E runner. Record actual platform and ZIP64 coverage separately. Resource, transfer and Python decisions follow Wayfinder #102, #104, #106, #109 and #110.
