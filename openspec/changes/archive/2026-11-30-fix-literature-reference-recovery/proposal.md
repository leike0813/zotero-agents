## Why

Reference review can accept bibliography fragments and later block them as invalid titles. Valid software and organization titles can also be rejected. The existing recovery path overlooks committed split errors, and the Host can replace the Skill's business failure with a missing-artifact error.

## What Changes

- Validate reference boundaries during split review and preserve titles supported by the source.
- Resume a blocked reference stage through `persist_references`, using the stored source and section scope while retaining classification, digest and score.
- Report explicit literature-analysis business failures before reading artifacts or applying Zotero changes.

## Capabilities

### Modified Capabilities

- `literature-workbench-workflows`: reference recovery and explicit failure handling in literature analysis.

## Impact

The pinned literature-analysis Skill contains the Python changes. The parent repository contains the workflow apply hook and offline regressions. Full and score-only result contracts use their existing artifact paths and managed-note operations.
