## Context

Split review conserves source tokens across a block. It can still separate a URL suffix or an unfinished author list. Title validation later requires every fragment to have its own title. The hard-block state survives in SQLite with the normalized source, scope and completed analysis stages.

## Goals

Keep supported titles, reject clear continuation splits early, recover a persisted hard block, and preserve the Skill error through settlement.

## Decisions

- Reuse `persist_references` for both repair paths. `quality_directives.repair_kind` selects `split_reviews` or `reference_reviews`. Split repair reconstructs the source packages from SQLite and checks their existing generation ID before replacing the derived workset.
- Retain an applied recovery receipt so retries can resume the regenerated core batches. Preserve classification, digest and score.
- Interpret a nonempty Skill `error.code` and `error.message` as a business failure at the literature-analysis apply boundary. Complete legacy results with an advisory `error.type` still use the existing apply contract.

## Risks / Trade-offs

Bibliographies may contain ambiguous short entries. The split gate requires clear continuation evidence, and the title gate considers separate author and title evidence in the original text. Validate against a local copy of an existing failed run and keep its source database read-only.
