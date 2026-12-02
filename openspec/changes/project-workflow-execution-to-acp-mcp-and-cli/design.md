## Context

Baseline `83daa6bded20826dd001b5f92f06e0cbd780f3e4`. Wayfinder decisions 103, 106 and 109 define the execution contract, authorization and rollout.

## Decisions

Keep the existing execution record, bound input identity, managed file channel and workflow apply owner. Resolve the bearer on each operation. Supply only the assigned reference and business fields in tool arguments. The optional CLI calls the same four operations over HTTP. Managed ACP binds its actual request ID before the first prompt and retains the reference across recovery. Consumers distinguish durable business delivery from backend termination.

## Verification

Exercise cross-transport retries and isolation, managed delivery without CLI, missing submissions, sequence and reconnect paths. Defer real-client and isolated Zotero platform acceptance until mainline integration with matching content and prebuilds.
