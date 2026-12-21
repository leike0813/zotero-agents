import { assert } from "chai";
import { DatabaseSync } from "node:sqlite";
import {
  LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
  LITERATURE_ARTIFACT_MIGRATION_ID,
  createLiteratureArtifactMigrationHostFromZoteroBroker,
  createLiteratureArtifactMigrationService,
  resetLiteratureArtifactMigrationRuntimeForTests,
  type MigrationPortableItemRef,
} from "../../src/modules/literatureArtifactMigration";
import {
  convertLegacyArtifactSet,
  resolveLiteratureArtifactMigrationConversion,
  type LegacyArtifactSetInput,
} from "../../src/modules/literatureArtifactMigration/converter";
import { hashSynthesisContractCanonicalJson } from "../../packages/synthesis-contracts/src/index";
import type {
  LiteratureArtifactApplyAnalysisResultDto,
  MutationExecutionResult,
} from "../../src/workflows/types";
import { generateSourceReferenceId } from "../../packages/synthesis-contracts/src/sourceReferenceArtifact";
import {
  configurePluginMutationAuthorityStorageFaultForTests,
  getLiteratureArtifactMigrationRun,
  listLiteratureArtifactMigrationRuns,
  listLiteratureArtifactMigrationSets,
  exportPluginStateStoreRowsForTests,
  resetPluginStateStoreForTests,
} from "../../src/modules/pluginStateStore";
import { createFailClosedZoteroHostCapabilityBroker } from "../helpers/zoteroHostCapabilityBrokerHarness";
import {
  buildDashboardSnapshot,
  createDefaultRuntimeLogFilters,
  type DashboardState,
} from "../../src/modules/dashboard/dashboardSnapshot";
import { ensureLiteratureMigrationTablesSchema } from "../../src/modules/pluginStateStore/literatureMigrationTables";
import {
  listRuntimeLogs,
  resetRuntimeLogHydrationForTests,
} from "../../src/modules/runtimeLogManager";
import {
  MutationAuthorityExecutionError,
  executeReservedMutation,
} from "../../src/modules/zoteroHostMutationAuthority";

describe("literature artifact migration", function () {
  beforeEach(function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    resetRuntimeLogHydrationForTests();
  });

  afterEach(function () {
    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    resetRuntimeLogHydrationForTests();
  });

  it("keeps every choice and selection unchanged when a batch cannot validate", async function () {
    const duplicate = { title: "Synthetic", year: 2024, authors: ["Example"] };
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "FIRST" },
            references: [duplicate, duplicate],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "INVALID" },
            references: [
              { ...duplicate, title: "x".repeat(1_100_000) },
              { ...duplicate, title: "x".repeat(1_100_000) },
            ],
          },
        ],
        applySet: async () => {
          throw new Error("review must not write");
        },
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("scan failed");
    const before = structuredClone(
      service.listCandidatePage({ runId: preview.runId }),
    );
    const args = {
      scanOperationId: preview.operationId,
      reasonCode: "duplicate_reference",
      kind: "merge_duplicates",
    };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = service.resolveCandidateIssuesBulk(args);
      assert.isFalse(result.ok);
      if (result.ok) throw new Error("invalid decision accepted");
      assert.equal(result.code, "decision_failed");
      assert.deepEqual(
        service.listCandidatePage({ runId: preview.runId }).items,
        before.items,
      );
      assert.deepEqual(
        service.listCandidatePage({ runId: preview.runId }).summary,
        before.summary,
      );
    }
    assert.isTrue(
      service.resolveCandidateIssuesBulk({ ...args, kind: "skip_candidate" })
        .ok,
    );
    assert.isTrue(
      service
        .listCandidatePage({ runId: preview.runId })
        .items.every((item) => item.disposition === "skip"),
    );
  });

  it("cancels cooperative decisions without publishing a partial batch and releases ownership", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () =>
          Array.from({ length: 30 }, (_, index) => ({
            libraryId: 1,
            parentRef: { libraryId: 1, key: `C${index}` },
            references: [
              { title: "Synthetic", year: 2024, authors: ["Example"] },
            ],
            citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
          })),
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    if (!preview.ok) throw new Error("scan failed");
    const before = structuredClone(
      service.listCandidatePage({ runId: preview.runId }).items,
    );
    const pending = service.resolveCandidateIssuesBulkAsync({
      scanOperationId: preview.operationId,
      reasonCode: "unresolved_linkage",
      kind: "keep_unresolved",
    });
    assert.equal(service.getActiveSnapshot()?.phase, "deciding");
    const busy = service.setCandidateSelection({
      scanOperationId: preview.operationId,
      candidateId: before[0]!.candidateId,
      selected: true,
    });
    assert.isFalse(busy.ok);
    assert.isTrue(service.stop({ runId: preview.runId }).ok);
    const stopped = await pending;
    assert.isFalse(stopped.ok);
    if (stopped.ok) throw new Error("stop ignored");
    assert.equal(stopped.code, "stopped");
    assert.deepEqual(
      service.listCandidatePage({ runId: preview.runId }).items,
      before,
    );
    assert.isNull(service.getActiveSnapshot());
    assert.isTrue(
      (
        await service.resolveCandidateIssuesBulkAsync({
          scanOperationId: preview.operationId,
          reasonCode: "unresolved_linkage",
          kind: "keep_unresolved",
        })
      ).ok,
    );
    assert.equal(
      service.listCandidatePage({ runId: preview.runId }).summary.selected,
      30,
    );
  });

  it("reopens bounded decision evidence for included and excluded terminal sets", async function () {
    const inputs = ["INCLUDED", "EXCLUDED"].map((key) => ({
      libraryId: 1,
      parentRef: { libraryId: 1, key },
      references: [{ title: "Synthetic", year: 2024, authors: ["Example"] }],
      citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
    }));
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => inputs,
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    if (!preview.ok) throw new Error("scan failed");
    assert.isTrue(
      service.resolveCandidateIssuesBulk({
        scanOperationId: preview.operationId,
        reasonCode: "unresolved_linkage",
        kind: "keep_unresolved",
      }).ok,
    );
    assert.isTrue(
      service.setCandidateSelection({
        scanOperationId: preview.operationId,
        candidateId: preview.candidates[1]!.candidateId,
        selected: false,
      }).ok,
    );
    assert.isTrue(
      (await service.apply({ scanOperationId: preview.operationId })).ok,
    );
    resetLiteratureArtifactMigrationRuntimeForTests();
    const page = service.listCandidatePage({ runId: preview.runId });
    assert.equal(page.items[0]!.outcome, "applied");
    assert.equal(page.items[1]!.outcome, "skipped");
    assert.equal(page.items[1]!.selectionSource, "individual");
    assert.deepEqual(page.items[0]!.originalReasonCodes, [
      "unresolved_linkage",
    ]);
    assert.equal(page.items[0]!.issues[0]!.decisionSource, "batch");
    assert.equal(page.items[0]!.issues[0]!.options[0]!.kind, "keep_unresolved");
    assert.isFalse(service.getPreviewForRun(preview.runId)?.ok === true);
  });

  it("retains individual exceptions while changing a full-plan group policy", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () =>
          Array.from({ length: 27 }, (_, index) => ({
            libraryId: 1,
            parentRef: { libraryId: 1, key: `P${index}` },
            references: [
              { title: "Synthetic", year: 2024, authors: ["Example"] },
            ],
            citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
          })),
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    if (!preview.ok) throw new Error("scan failed");
    const initial = service.listCandidatePage({ runId: preview.runId });
    const candidate = initial.items[0]!;
    const issue = candidate.issues.find(
      (entry) => entry.reasonCode === "unresolved_linkage",
    )!;
    const skip = issue.options.find(
      (entry) => entry.kind === "skip_candidate",
    )!;
    assert.isTrue(
      service.resolveCandidateIssue({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        issueId: issue.issueId,
        optionId: skip.optionId,
      }).ok,
    );
    const bulk = service.resolveCandidateIssuesBulk({
      scanOperationId: preview.operationId,
      reasonCode: "unresolved_linkage",
      kind: "keep_unresolved",
    });
    assert.isTrue(bulk.ok);
    if (!bulk.ok) throw new Error("bulk failed");
    assert.equal(bulk.affected, 26);
    const after = service.listCandidatePage({ runId: preview.runId });
    assert.equal(after.summary.selected, 26);
    assert.equal(after.items[0]?.disposition, "skip");
    assert.equal(after.items[1]?.issues[0]?.decisionSource, "batch");
    assert.equal(after.items[0]?.issues[0]?.decisionSource, "individual");
    assert.isTrue(
      service.resolveCandidateIssuesBulk({
        scanOperationId: preview.operationId,
        reasonCode: "unresolved_linkage",
        kind: "drop_unresolved",
      }).ok,
    );
    assert.equal(
      service.listCandidatePage({ runId: preview.runId }).items[0]?.disposition,
      "skip",
    );
    assert.isTrue(
      service.resolveCandidateIssue({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        issueId: issue.issueId,
        optionId: "",
      }).ok,
    );
    const reset = service.listCandidatePage({ runId: preview.runId });
    assert.equal(reset.summary.selected, 27);
    assert.equal(reset.items[0]?.issues[0]?.decisionSource, "batch");
    assert.equal(reset.items[0]?.droppedCount, 1);
    assert.isTrue(
      service.setCandidateSelection({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        selected: false,
      }).ok,
    );
    assert.isTrue(
      service.resolveCandidateIssuesBulk({
        scanOperationId: preview.operationId,
        reasonCode: "unresolved_linkage",
        kind: "keep_unresolved",
      }).ok,
    );
    assert.equal(
      service.listCandidatePage({ runId: preview.runId }).items[0]?.disposition,
      "skip",
    );
  });

  it("projects the current migration version and personal library", async function () {
    const state: DashboardState = {
      backends: [],
      selectedTabKey: "migrations",
      selectedLiteratureMigrationRunId: "",
      literatureMigrationCandidateQuery: {
        search: "",
        classification: "",
        reasonCode: "",
        disposition: "",
      },
      selectedBackendSubviewById: new Map(),
      selectedLogTaskByBackendId: new Map(),
      selectedLogEntryByBackendId: new Map(),
      selectedWorkflowOptionsWorkflowId: "",
      workflowSettingsDraftById: new Map(),
      workflowSettingsSaveStateById: new Map(),
      workflowSettingsSaveErrorById: new Map(),
      workflowSettingsSaveTimerById: new Map(),
      runtimeLogFilters: createDefaultRuntimeLogFilters(),
      runtimeLogSelectedIdSet: new Set(),
      homeWorkflowDocWorkflowId: "",
      selectedProductId: "",
      selectedProductAssetId: "",
      selectedProductSection: "products",
      selectedFeedbackProductId: "",
      feedbackSkillFilter: "",
      selectedFeedbackProductIds: new Set(),
      productExportInProgress: false,
      homeWorkflowDocCacheByWorkflowId: new Map(),
    };

    const snapshot = await buildDashboardSnapshot({
      state,
      backends: [],
      history: [],
      active: [],
    });

    assert.equal(
      snapshot.literatureArtifactMigrationView?.definitionVersion,
      LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
    );
    assert.equal(
      snapshot.literatureArtifactMigrationView?.libraryId,
      Zotero.Libraries.userLibraryID,
    );
  });

  it("uses deterministic content evidence and never treats ref_number as identity", function () {
    const input: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [
        {
          legacyId: "ref-1",
          refNumber: 1,
          title: "A Study",
          year: "2024",
          authors: ["Ada Lovelace"],
          rawCitation: "Lovelace (2024)",
        },
      ],
      citation: {
        items: [
          {
            title: "A Study",
            year: 2024,
            authors: ["Ada Lovelace"],
            mentions: [{ rawCitation: "Lovelace (2024)" }],
          },
        ],
      },
    };
    const plan = convertLegacyArtifactSet(input, {
      idFactory: generateSourceReferenceId,
    });
    assert.equal(plan.classification, "ready");
    assert.equal(plan.verifiedCount, 1);
    assert.equal(plan.droppedCount, 0);
    assert.notEqual(plan.references.references[0]?.sourceReferenceId, "ref-1");
    assert.match(
      plan.references.references[0]?.sourceReferenceId || "",
      /^[0-9a-f-]{36}$/,
    );
  });

  for (const field of ["url", "ISBN", "ISSN", "citekey"]) {
    it(`does not link different papers by shared ${field}`, function () {
      const plan = convertLegacyArtifactSet({
        libraryId: 1,
        parentRef: { libraryId: 1, key: "PARENT" },
        references: [
          {
            sourceReferenceId: "REF-A",
            title: "Alpha",
            year: 2020,
            authors: ["Alice"],
            [field]: "shared-value",
          },
        ],
        citation: {
          items: [
            {
              title: "Beta",
              year: 2021,
              authors: ["Bob"],
              [field]: "shared-value",
              mentions: [{ rawCitation: "Beta (2021)" }],
            },
          ],
        },
      });
      assert.equal(plan.classification, "review_required");
      assert.include(plan.reasonCodes, "unresolved_linkage");
      assert.isEmpty(plan.citation?.items);
    });
  }

  it("blocks explicit identity whose supplied bibliographic facts conflict", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [
        {
          sourceReferenceId: "REF-A",
          title: "Alpha",
          year: 2020,
          authors: ["Alice"],
          DOI: "10.1234/alpha",
        },
      ],
      citation: {
        items: [
          {
            sourceReferenceId: "REF-A",
            title: "Beta",
            year: 2021,
            authors: ["Bob"],
            DOI: "10.1234/beta",
            mentions: [{ rawCitation: "Beta" }],
          },
        ],
      },
    });
    assert.equal(plan.classification, "blocked");
    assert.include(plan.reasonCodes, "conflicting_evidence");
  });

  it("preserves an explicit identity when no contradicting facts are supplied", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [
        {
          sourceReferenceId: "REF-A",
          title: "Alpha",
          year: 2020,
          authors: ["Alice"],
        },
      ],
      citation: {
        items: [
          { sourceReferenceId: "REF-A", mentions: [{ rawCitation: "Alpha" }] },
        ],
      },
    });
    assert.equal(plan.classification, "ready");
    assert.equal(plan.citation?.items[0]?.sourceReferenceId, "REF-A");
  });

  for (const evidence of [
    { DOI: "https://doi.org/10.1234/ALPHA" },
    { raw: "Alpha (2020)" },
  ]) {
    it(`links citation-only ${Object.keys(evidence)[0]} evidence without requiring a full snapshot`, function () {
      const plan = convertLegacyArtifactSet({
        libraryId: 1,
        parentRef: { libraryId: 1, key: "PARENT" },
        references: [
          {
            sourceReferenceId: "REF-A",
            title: "Alpha",
            year: 2020,
            authors: ["Alice"],
            DOI: "10.1234/alpha",
            raw: "Alpha (2020)",
          },
        ],
        citation: {
          items: [{ ...evidence, mentions: [{ rawCitation: "Alpha" }] }],
        },
      });
      assert.equal(plan.classification, "ready");
      assert.equal(plan.citation?.items[0]?.sourceReferenceId, "REF-A");
    });
  }

  it("blocks a conflicting snapshot with the same raw reference instead of recovering a duplicate", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [
        {
          title: "Alpha",
          year: 2020,
          authors: ["Alice"],
          raw: "Shared citation",
        },
      ],
      citation: {
        snapshots: [
          {
            title: "Beta",
            year: 2021,
            authors: ["Bob"],
            raw: "Shared citation",
          },
        ],
      },
    });
    assert.equal(plan.classification, "blocked");
    assert.include(plan.reasonCodes, "conflicting_evidence");
    assert.equal(plan.recoveredCount, 0);
  });

  it("recovers a sufficient citation snapshot with a fresh id and review evidence", function () {
    const input: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      legacyPayload: {
        items: [
          {
            id: "ref-1",
            raw: "Lovelace, A. (2024). A Study.",
            confidence: 0.8,
            title: "A Study",
            year: "2024",
            author: ["Ada Lovelace"],
          },
        ],
      },
      citation: {
        mentions: [{ rawCitation: "Lovelace (2024)" }],
        snapshots: [
          {
            rawCitation: "Hopper (2023)",
            title: "Another Study",
            year: 2024,
            authors: ["Grace Hopper"],
          },
        ],
      },
    };
    const plan = convertLegacyArtifactSet(input, {
      idFactory: generateSourceReferenceId,
    });
    assert.equal(plan.classification, "review_required");
    assert.equal(plan.recoveredCount, 1);
    assert.include(plan.reasonCodes, "citation_snapshot_recovery");
    assert.equal(plan.references.references[1]?.bibliography.year, 2024);
  });

  it("blocks citation-only library input and preserves no dropped conversion", function () {
    const input: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      citation: { mentions: [{ rawCitation: "unknown" }] },
    };
    const plan = convertLegacyArtifactSet(input);
    assert.equal(plan.classification, "blocked");
    assert.include(plan.reasonCodes, "citation_only");
    assert.equal(convertLegacyArtifactSet(input).droppedCount, 0);
  });

  it("accepts an explicit empty References source with an empty Citation", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [
        { payloadType: "references-json", value: { references: [] } },
      ],
      citation: { summary: "", items: [] },
    });

    assert.equal(plan.classification, "ready");
    assert.deepEqual(plan.references.references, []);
    assert.notInclude(plan.reasonCodes, "citation_only");
  });

  it("keeps mentions unresolved when an existing canonical References basis is empty", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      canonicalNotes: [
        {
          ref: { libraryId: 1, key: "REFERENCES" },
          noteKind: "references",
          revision: "canonical-empty",
          payload: { schema: "source_reference_artifact.v1", references: [] },
        },
      ],
      citation: { mentions: [{ rawCitation: "Unknown (2024)" }] },
    });

    assert.equal(plan.classification, "review_required");
    assert.equal(plan.references.references.length, 0);
    assert.equal(plan.citation?.unresolved.length, 1);
    assert.notInclude(plan.reasonCodes, "citation_only");
  });

  it("keeps an invalid canonical References artifact blocked beside empty legacy refs", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [],
      canonicalNotes: [
        {
          ref: { libraryId: 1, key: "REFERENCES" },
          noteKind: "references",
          revision: "canonical-invalid",
          payload: { schema: "invalid" },
        },
      ],
    });

    assert.equal(plan.classification, "blocked");
    assert.include(plan.reasonCodes, "invalid_canonical_artifact");
  });

  it("keeps malformed or discarded References sources blocked", function () {
    for (const references of [{ malformed: true }, [{ year: 2024 }]]) {
      const plan = convertLegacyArtifactSet({
        libraryId: 1,
        parentRef: { libraryId: 1, key: "PARENT" },
        references,
        citation: { summary: "", items: [] },
      });
      assert.equal(plan.classification, "blocked");
      assert.notInclude(plan.reasonCodes, "citation_only");
      assert.oneOf(plan.reasonCodes[0], ["damaged_input", "data_loss"]);
    }
  });

  it("uses the same explicit empty-source rule in Import preview scanning", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "PARENT" },
            filePayloads: [
              { payloadType: "references-json", value: { references: [] } },
            ],
            citation: { summary: "", items: [] },
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });

    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("scan failed");
    assert.equal(preview.candidates[0]?.classification, "ready");
  });

  it("does not use a full report as a missing or empty Citation summary", function () {
    for (const summary of [undefined, ""] as const) {
      const plan = convertLegacyArtifactSet({
        libraryId: 1,
        parentRef: { libraryId: 1, key: "PARENT" },
        references: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
        citation: {
          summary,
          report_md: "report text".repeat(10_000),
          items: [],
        },
      });
      assert.equal(plan.classification, "ready");
      assert.equal(plan.citation?.summary, "");
    }
  });

  it("allows offline Citation recovery only when canonical References already exist", function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const references = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef,
      references: [{ title: "A Study", year: 2024, authors: ["Ada Lovelace"] }],
    }).references.references;
    const plan = convertLegacyArtifactSet(
      {
        libraryId: 1,
        parentRef,
        citation: {
          items: [
            {
              title: "A Study",
              year: 2024,
              authors: ["Ada Lovelace"],
              mentions: [{ rawCitation: "Lovelace (2024)" }],
            },
          ],
        },
        existingReferences: references,
      },
      { allowCitationOnlyWithExistingReferences: true },
    );
    assert.equal(plan.classification, "ready");
    assert.notInclude(plan.reasonCodes, "citation_only");
    assert.equal(
      plan.citation?.items[0]?.sourceReferenceId,
      references[0]?.sourceReferenceId,
    );
  });

  it("repairs nested legacy Citation against canonical References", function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const references = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef,
      references: [{ title: "A Study", year: 2024, authors: ["Ada Lovelace"] }],
    }).references;
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef,
      canonicalNotes: [
        {
          ref: { libraryId: 1, key: "REFERENCES" },
          noteKind: "references",
          revision: "canonical-1",
          payload: references,
        },
      ],
      filePayloads: [
        {
          payloadType: "citation-analysis-json",
          value: {
            items: [
              {
                reference: {
                  title: "A Study",
                  year: 2024,
                  author: ["Ada Lovelace"],
                },
                metadata: {
                  role_in_context: "baseline evidence",
                  key_reference_reason: "central comparison",
                },
                mentions: [{ marker: "[1]", snippet: "x".repeat(700) }],
              },
            ],
          },
        },
      ],
    });

    assert.equal(plan.classification, "ready");
    assert.notInclude(plan.reasonCodes, "citation_only");
    assert.notInclude(plan.reasonCodes, "no_references");
    assert.equal(plan.verifiedCount, 1);
    assert.deepEqual(plan.references, references);
    assert.equal(
      plan.citation?.items[0]?.sourceReferenceId,
      references.references[0]?.sourceReferenceId,
    );
    assert.equal(plan.citation?.items[0]?.role_in_context, "baseline evidence");
    assert.equal(
      plan.citation?.items[0]?.key_reference_reason,
      "central comparison",
    );
    assert.lengthOf(
      Array.from(plan.citation?.items[0]?.mentions[0]?.snippet || ""),
      512,
    );
  });

  it("shrinks a recoverable legacy Citation below the canonical byte limit", function () {
    // Canonicalizing 1_600 mentions is CPU-bound; the default 2s budget is not
    // enough on slower hosts.
    this.timeout(10_000);
    const parentRef = { libraryId: 1, key: "PARENT" };
    const references = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef,
      references: [{ title: "A Study", year: 2024, authors: ["Ada Lovelace"] }],
    }).references;
    const plan = convertLegacyArtifactSet(
      {
        libraryId: 1,
        parentRef,
        canonicalNotes: [
          {
            ref: { libraryId: 1, key: "REFERENCES" },
            noteKind: "references",
            revision: "canonical-1",
            payload: references,
          },
        ],
        filePayloads: [
          {
            payloadType: "citation-analysis-json",
            value: {
              items: [
                {
                  reference: {
                    title: "A Study",
                    year: 2024,
                    authors: ["Ada Lovelace"],
                  },
                  mentions: Array.from({ length: 1_600 }, (_, index) => ({
                    mention_id: `mention-${index}`,
                    marker: "[1]",
                    snippet: "x".repeat(700),
                  })),
                },
              ],
            },
          },
        ],
      },
      { mentionIdFactory: (index) => `generated-${index}` },
    );

    assert.equal(plan.classification, "ready");
    assert.equal(plan.citation?.items[0]?.mentions.length, 1_600);
    assert.isBelow(
      new TextEncoder().encode(JSON.stringify(plan.citation)).byteLength,
      1024 * 1024 + 1,
    );
    assert.isBelow(
      Math.max(
        ...(plan.citation?.items[0]?.mentions || []).map(
          (mention) => Array.from(mention.snippet || "").length,
        ),
      ),
      512,
    );
  });

  it("previews legacy file payloads without consuming the import files", function () {
    const referencesFile = {
      payloadType: "references-json",
      value: {
        items: [
          {
            id: "legacy-reference-id",
            title: "A Study",
            year: 2024,
            authors: ["Ada Lovelace"],
          },
        ],
      },
    };
    const citationFile = {
      payloadType: "citation-analysis-json",
      value: {
        items: [
          {
            title: "A Study",
            year: 2024,
            authors: ["Ada Lovelace"],
            mentions: [{ rawCitation: "Lovelace (2024)" }],
          },
        ],
      },
    };
    const originalFiles = structuredClone([referencesFile, citationFile]);
    const input: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [referencesFile, citationFile],
    };
    const preview = convertLegacyArtifactSet(input, {
      idFactory: generateSourceReferenceId,
    });
    assert.equal(preview.classification, "ready");
    assert.equal(preview.references.schema, "source_reference_artifact.v1");
    assert.equal(preview.citation?.schema, "citation_analysis_artifact.v1");
    assert.deepEqual([referencesFile, citationFile], originalFiles);
    assert.notEqual(
      preview.references.references[0]?.sourceReferenceId,
      "legacy-reference-id",
    );
  });

  it("keeps same-valued payloads from separate notes in the duplicate gate", function () {
    const references = {
      items: [
        {
          title: "A Study",
          year: 2024,
          authors: ["Ada Lovelace"],
        },
      ],
    };
    const firstNote = { libraryId: 1, key: "LEGACY-1" };
    const secondNote = { libraryId: 1, key: "LEGACY-2" };
    const crossNote = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [
        {
          payloadType: "references-json",
          value: references,
          sourceRef: firstNote,
        },
        {
          payloadType: "references-json",
          value: references,
          sourceRef: secondNote,
        },
      ],
      legacyNotes: [
        {
          ref: firstNote,
          html: "",
          revision: "one",
          payloads: [{ payloadType: "references-json", value: references }],
        },
        {
          ref: secondNote,
          html: "",
          revision: "two",
          payloads: [{ payloadType: "references-json", value: references }],
        },
      ],
    });
    assert.equal(crossNote.originalReferenceCount, 2);
    assert.include(crossNote.reasonCodes, "duplicate_reference");
    assert.equal(crossNote.classification, "blocked");

    const sameNote = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [
        {
          payloadType: "references-json",
          value: references,
          sourceRef: firstNote,
        },
        {
          payloadType: "references-json",
          value: references,
          sourceRef: firstNote,
        },
      ],
      legacyNotes: [
        {
          ref: firstNote,
          html: "",
          revision: "one",
          payloads: [{ payloadType: "references-json", value: references }],
        },
      ],
    });
    assert.equal(sameNote.originalReferenceCount, 1);
    assert.notInclude(sameNote.reasonCodes, "duplicate_reference");
  });

  it("merges transitive duplicate reference evidence into one retained source", function () {
    const conversion = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [
        {
          title: "Alpha",
          year: 2020,
          authors: ["Ada"],
          doi: "10.1000/shared",
        },
        {
          title: "Bridge",
          year: 2021,
          authors: ["Bob"],
          doi: "10.1000/shared",
        },
        { title: "Bridge", year: 2021, authors: ["Bob"] },
      ],
    });

    const resolved = resolveLiteratureArtifactMigrationConversion(conversion, [
      { reasonCode: "duplicate_reference", kind: "merge_duplicates" },
    ]);

    assert.lengthOf(resolved.references.references, 1);
  });

  it("preserves known non-target managed payload kinds", function () {
    const references = {
      items: [
        {
          title: "A Study",
          year: 2024,
          authors: ["Ada Lovelace"],
        },
      ],
    };
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [
        { payloadType: "references-json", value: references },
        { payloadType: "digest-markdown", value: "digest" },
        {
          payloadType: "literature-matching-metadata-json",
          value: { matchedAt: "2026-09-11T00:00:00.000Z" },
        },
      ],
      legacyNotes: [
        {
          ref: { libraryId: 1, key: "LEGACY-NOTE" },
          html: '<span data-zs-payload="digest-markdown">digest</span>',
          revision: "one",
          payloads: [
            { payloadType: "references-json", value: references },
            { payloadType: "digest-markdown", value: "digest" },
            {
              payloadType: "literature-matching-metadata-json",
              value: { matchedAt: "2026-09-11T00:00:00.000Z" },
            },
          ],
        },
      ],
    });
    assert.equal(plan.classification, "ready");
    assert.notInclude(plan.reasonCodes, "unsupported_input");
    assert.notInclude(
      plan.diagnostics,
      "unsupported legacy payload type: digest-markdown",
    );
    assert.notInclude(
      plan.diagnostics,
      "unsupported legacy payload type: literature-matching-metadata-json",
    );
  });

  it("blocks an unknown managed payload kind", function () {
    const plan = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      filePayloads: [
        {
          payloadType: "references-json",
          value: {
            items: [
              { title: "A Study", year: 2024, authors: ["Ada Lovelace"] },
            ],
          },
        },
        { payloadType: "future-managed-json", value: { future: true } },
      ],
    });

    assert.equal(plan.classification, "blocked");
    assert.include(plan.reasonCodes, "unsupported_input");
    assert.include(
      plan.diagnostics,
      "unsupported legacy payload type: future-managed-json",
    );
  });

  it("persists only a basis hash and never stores raw legacy evidence", async function () {
    const secret = '<div data-zs-payload="references-json">private HTML</div>';
    const noteRef = { libraryId: 1, key: "LEGACY-NOTE" };
    const references = {
      items: [
        {
          title: "A Study",
          year: 2024,
          authors: ["Ada Lovelace"],
        },
      ],
    };
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "PARENT" },
            noteContents: [secret],
            filePayloads: [
              {
                payloadType: "references-json",
                value: references,
                sourceRef: noteRef,
              },
            ],
            legacyNotes: [
              {
                ref: noteRef,
                html: secret,
                revision: "revision-1",
                payloads: [
                  { payloadType: "references-json", value: references },
                ],
              },
            ],
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
      idFactory: () => "source-id",
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    const sets = listLiteratureArtifactMigrationSets({
      runId: preview.ok ? preview.runId : "",
      limit: 10,
    });
    assert.lengthOf(sets, 1);
    assert.match(sets[0]?.basisHash || "", /^[0-9a-f]+$/);
    assert.notProperty(sets[0], "basis");
    assert.notInclude(JSON.stringify(sets), secret);
    const durableRows = exportPluginStateStoreRowsForTests();
    assert.notInclude(
      JSON.stringify(durableRows.literatureMigrationSets),
      secret,
    );
    assert.notInclude(
      JSON.stringify(durableRows.literatureMigrationSets),
      "private HTML",
    );
  });

  it("retains canonical same-kind notes and blocks mixed legacy candidates", async function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const canonicalReferences = convertLegacyArtifactSet(
      {
        libraryId: 1,
        parentRef,
        references: [
          { title: "Canonical Study", year: 2024, authors: ["Ada"] },
        ],
      },
      { idFactory: () => "canonical-id" },
    ).references;
    const noteRefs = [
      { libraryId: 1, key: "LEGACY-NOTE" },
      { libraryId: 1, key: "CANONICAL-NOTE" },
    ];
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: [{ kind: "regular", ref: parentRef }],
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async () => ({
          notes: noteRefs.map((ref) => ({ ref })),
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    const localControl = {
      readLegacyForMigration: async (ref: { key: string }) =>
        ref.key === "CANONICAL-NOTE"
          ? {
              kind: "canonical_managed" as const,
              html: '<div data-zs-note-kind="references"></div>',
              revision: "canonical-1",
              payloads: [
                {
                  payloadType: "references-json",
                  value: canonicalReferences,
                },
              ],
            }
          : {
              kind: "legacy" as const,
              html: '<span data-zs-payload="references-json"></span>',
              revision: "legacy-1",
              payloads: [
                {
                  payloadType: "references-json",
                  value: {
                    items: [
                      {
                        title: "Legacy Study",
                        year: 2024,
                        authors: ["Ada"],
                      },
                    ],
                  },
                },
              ],
            },
      applyParentSet: async () => {
        throw new Error("not used by scan");
      },
    } as unknown as NonNullable<
      Parameters<
        typeof createLiteratureArtifactMigrationHostFromZoteroBroker
      >[1]
    >["localControl"];
    const host = createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
      localControl,
    });

    const [input] = await host.scanLibrary({ libraryId: 1 });
    assert.isOk(input);
    assert.lengthOf(input?.legacyNotes || [], 1);
    assert.lengthOf(input?.canonicalNotes || [], 1);
    const conversion = convertLegacyArtifactSet(input!, {
      idFactory: () => "legacy-id",
    });
    assert.equal(conversion.classification, "blocked");
    assert.include(conversion.reasonCodes, "canonical_conflict");
  });

  it("redacts raw legacy payload read errors from migration diagnostics", async function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const noteRef = { libraryId: 1, key: "LEGACY-NOTE" };
    const secret = "/private/library/payload.bin";
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: [{ kind: "regular", ref: parentRef }],
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async () => ({
          notes: [{ ref: noteRef }],
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    const localControl = {
      readLegacyForMigration: async () => ({
        kind: "legacy" as const,
        html: '<span data-zs-payload="references-json"></span>',
        revision: "legacy-1",
        payloads: [{ payloadType: "references-json", error: secret }],
      }),
      applyParentSet: async () => {
        throw new Error("not used by scan");
      },
    } as unknown as NonNullable<
      Parameters<
        typeof createLiteratureArtifactMigrationHostFromZoteroBroker
      >[1]
    >["localControl"];
    const host = createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
      localControl,
    });
    const [input] = await host.scanLibrary({ libraryId: 1 });
    assert.isOk(input);
    assert.deepEqual(input?.readErrors, [
      "references-json: payload_read_failed",
    ]);
    assert.notInclude(JSON.stringify(input), secret);
  });

  it("repairs Citation without rewriting canonical References or forwarding damage acceptance", async function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const referencesNoteRef = { libraryId: 1, key: "REFERENCES" };
    const citationNoteRef = { libraryId: 1, key: "LEGACY-CITATION" };
    const references = convertLegacyArtifactSet({
      libraryId: 1,
      parentRef,
      references: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
    }).references;
    const legacyCitation = {
      items: [
        {
          reference: { title: "A Study", year: 2024, author: ["Ada"] },
          metadata: { role_in_context: "baseline" },
          mentions: [{ marker: "[1]", snippet: "x".repeat(700) }],
        },
      ],
    };
    const capturedInputs: Array<Record<string, unknown>> = [];
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: [{ kind: "regular" as const, ref: parentRef }],
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async () => ({
          notes: [{ ref: referencesNoteRef }, { ref: citationNoteRef }],
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    const localControl = {
      readLegacyForMigration: async (ref: { key: string }) =>
        ref.key === referencesNoteRef.key
          ? {
              kind: "canonical_managed" as const,
              html: '<div data-zs-note-kind="references"></div>',
              revision: "canonical-1",
              payloads: [{ payloadType: "references-json", value: references }],
            }
          : {
              kind: "legacy" as const,
              html: '<span data-zs-payload="citation-analysis-json"></span>',
              revision: "legacy-1",
              payloads: [
                {
                  payloadType: "citation-analysis-json",
                  value: legacyCitation,
                },
              ],
            },
      applyParentSet: async (input: Record<string, unknown>) => {
        capturedInputs.push(input);
        throw new Error("captured parent-set input");
      },
    } as unknown as NonNullable<
      Parameters<
        typeof createLiteratureArtifactMigrationHostFromZoteroBroker
      >[1]
    >["localControl"];
    const host = createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
      localControl,
    });
    const [input] = await host.scanLibrary({ libraryId: 1 });
    assert.isOk(input);
    const conversion = convertLegacyArtifactSet(input!, {
      idFactory: () => "source-id",
    });
    assert.equal(conversion.classification, "ready");
    assert.equal(conversion.verifiedCount, 1);
    try {
      await host.applySet({
        runId: "run-1",
        libraryId: 1,
        parentRef,
        operationId: "operation-repair-citation",
        candidate: {
          ...conversion,
          candidateId: "candidate-1",
          ordinal: 1,
          title: "Parent",
          parentRef,
          libraryId: 1,
          disposition: "include",
          issues: [],
          outcome: "preview",
          conversion,
        },
      });
      assert.fail("parent-set capture must stop the adapter");
    } catch (error) {
      assert.equal((error as Error).message, "captured parent-set input");
    }

    const entries = capturedInputs[0]?.entries as Array<{
      noteKind: string;
      payload: unknown;
    }>;
    assert.deepEqual(
      entries.map((entry) => entry.noteKind),
      ["citation-analysis"],
    );
    assert.isTrue(capturedInputs[0]?.compactCitationSnippets);
    assert.notProperty(capturedInputs[0]!, "acceptedDamagedInput");
  });

  it("stops the production scan before reading the next parent", async function () {
    const parents = [
      { libraryId: 1, key: "PARENT-1" },
      { libraryId: 1, key: "PARENT-2" },
    ];
    let notePageReads = 0;
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: parents.map((ref) => ({ kind: "regular" as const, ref })),
          hasMore: false,
          nextCursor: null,
          totalScanned: 2,
        }),
        getItemNotes: async () => {
          notePageReads += 1;
          return { notes: [], hasMore: false, nextCursor: null };
        },
      },
    });
    const host = createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
      localControl: {
        readLegacyForMigration: async () => ({ kind: "unmanaged" as const }),
        applyParentSet: async () => {
          throw new Error("not used by scan");
        },
      } as unknown as NonNullable<
        Parameters<
          typeof createLiteratureArtifactMigrationHostFromZoteroBroker
        >[1]
      >["localControl"],
    });
    const progress: Array<{ completed: number; total: number | null }> = [];

    await host.scanLibrary({
      libraryId: 1,
      reportProgress: (entry) => {
        progress.push({ completed: entry.completed, total: entry.total });
        return entry.completed < 1;
      },
    });

    assert.equal(notePageReads, 1);
    assert.deepInclude(progress.at(-1), { completed: 1, total: 2 });
  });

  it("accepts only an exact verified canonical parent set before cleanup", async function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const legacyNoteRef = { libraryId: 1, key: "LEGACY-NOTE" };
    const legacyReferences = {
      items: [
        {
          title: "A Study",
          year: 2024,
          authors: ["Ada Lovelace"],
        },
      ],
    };
    let wrongParent = false;
    let preservedVisibleHtml = "";
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: [{ kind: "regular", ref: parentRef }],
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async () => ({
          notes: [{ ref: legacyNoteRef }],
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    const idFactory = () => "source-id";
    const localControl = {
      readLegacyForMigration: async () => ({
        kind: "legacy" as const,
        html:
          '<span data-zs-payload="references-json">legacy references</span>' +
          '<span data-zs-payload="literature-matching-metadata-json">matching metadata</span>',
        revision: "legacy-1",
        payloads: [
          { payloadType: "references-json", value: legacyReferences },
          {
            payloadType: "literature-matching-metadata-json",
            value: { score: 1 },
          },
        ],
      }),
      applyParentSet: async (input) => {
        preservedVisibleHtml = input.entries[0]?.visibleHtml || "";
        const conversion = convertLegacyArtifactSet(
          {
            libraryId: 1,
            parentRef,
            filePayloads: [
              { payloadType: "references-json", value: legacyReferences },
            ],
            legacyNotes: [
              {
                ref: legacyNoteRef,
                html: '<span data-zs-payload="references-json"></span>',
                revision: "legacy-1",
                payloads: [
                  { payloadType: "references-json", value: legacyReferences },
                ],
              },
            ],
          },
          { idFactory },
        );
        const referencesBasis = hashSynthesisContractCanonicalJson(
          conversion.references,
        );
        const notes = [
          {
            kind: "managed" as const,
            noteKind: "references" as const,
            ref: legacyNoteRef,
            parentRef,
            title: "References",
            payload: conversion.references,
            payloadBytes: 1,
            detailBytes: 1,
            revision: "canonical-1",
          },
        ];
        const result = {
          outcome: "committed" as const,
          result: {
            notes: notes.map((note) => ({
              ...note,
              ...(wrongParent
                ? { parentRef: { libraryId: 1, key: "OTHER" } }
                : {}),
            })),
            referencesBasis,
          },
        } as unknown as MutationExecutionResult<LiteratureArtifactApplyAnalysisResultDto>;
        return result;
      },
    } as unknown as NonNullable<
      Parameters<
        typeof createLiteratureArtifactMigrationHostFromZoteroBroker
      >[1]
    >["localControl"];
    const host = createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
      localControl,
    });
    const service = createLiteratureArtifactMigrationService({
      host,
      idFactory,
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: [preview.candidates[0]!.candidateId],
    });
    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected migration result");
    assert.equal(result.state, "completed");
    assert.notInclude(preservedVisibleHtml, "legacy references");
    assert.include(preservedVisibleHtml, "matching metadata");

    resetPluginStateStoreForTests();
    resetLiteratureArtifactMigrationRuntimeForTests();
    wrongParent = true;
    const retryService = createLiteratureArtifactMigrationService({
      host,
      idFactory,
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const retryPreview = await retryService.scan({ libraryId: 1 });
    assert.isTrue(retryPreview.ok);
    if (!retryPreview.ok) throw new Error("expected retry preview");
    const retryResult = await retryService.apply({
      scanOperationId: retryPreview.operationId,
      candidateIds: [retryPreview.candidates[0]!.candidateId],
    });
    assert.isTrue(retryResult.ok);
    if (!retryResult.ok) throw new Error("expected retry result");
    assert.equal(retryResult.state, "completed_with_attention");
    assert.equal(
      listLiteratureArtifactMigrationSets({
        runId: retryResult.runId,
        limit: 10,
      })[0]?.outcome,
      "repair_required",
    );
  });

  it("marks a zero-residual resource limit as safe for batch continuation", async function () {
    const parentRef = { libraryId: 1, key: "PARENT" };
    const noteRef = { libraryId: 1, key: "LEGACY-NOTE" };
    const references = {
      items: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
    };
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: [{ kind: "regular", ref: parentRef, title: "Parent paper" }],
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async () => ({
          notes: [{ ref: noteRef }],
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    const localControl = {
      readLegacyForMigration: async () => ({
        kind: "legacy" as const,
        html: '<span data-zs-payload="references-json"></span>',
        revision: "legacy-1",
        payloads: [{ payloadType: "references-json", value: references }],
      }),
      applyParentSet: async () =>
        ({
          outcome: "failed",
          attempt: {
            schema: "zotero-agents.mutation-attempt.v1",
            attemptId: "attempt-1",
            operationId: "operation-1",
            operation: "managed_note.apply_parent_set",
            status: "failed",
            error: {
              code: "resource_limited",
              phase: "compensation",
              recovery: "retry_same_operation",
              message: "managed note payload is ambiguous",
              details: {
                phase: "commit",
                recovery: "retry_same_operation",
                affectedCount: 2,
                residualCount: 0,
              },
            },
            affectedRefs: [
              { kind: "item", ref: noteRef },
              { kind: "item", ref: { libraryId: 1, key: "CITATION-NOTE" } },
            ],
            residualRefs: [],
          },
        }) as unknown as MutationExecutionResult<LiteratureArtifactApplyAnalysisResultDto>,
    } as unknown as NonNullable<
      Parameters<
        typeof createLiteratureArtifactMigrationHostFromZoteroBroker
      >[1]
    >["localControl"];
    const service = createLiteratureArtifactMigrationService({
      host: createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
        localControl,
      }),
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");

    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: [preview.candidates[0]!.candidateId],
    });

    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected durable failed result");
    assert.equal(result.state, "completed_with_attention");
    const receipt = listLiteratureArtifactMigrationSets({
      runId: result.runId,
      limit: 10,
    })[0];
    assert.equal(receipt?.outcome, "failed");
    assert.deepEqual(receipt?.diagnostics, [
      "mutation:resource_limited",
      "phase:compensation",
      "recovery:retry_same_operation",
      "message:managed note payload is ambiguous",
      "mutation_operation:managed_note.apply_parent_set",
      "operation_id:operation-1",
      "attempt_id:attempt-1",
      "effect_phase:commit",
      "affected_count:2",
      "residual_count:0",
    ]);
    const logs = listRuntimeLogs({ runId: result.runId });
    assert.lengthOf(logs, 1);
    assert.deepInclude(logs[0], {
      level: "error",
      scope: "state-machine",
      runId: result.runId,
      component: "literature-artifact-migration",
      operation: "managed_note.apply_parent_set",
      phase: "compensation",
      stage: "set-failed",
      message: "managed note payload is ambiguous",
    });
    assert.deepInclude(logs[0]?.details as Record<string, unknown>, {
      candidateId: preview.candidates[0]?.candidateId,
      operationId: "operation-1",
      attemptId: "attempt-1",
      code: "resource_limited",
      recovery: "retry_same_operation",
      effectPhase: "commit",
      affectedCount: 2,
      residualCount: 0,
    });

    const bundle = service.buildDiagnosticBundle({ runId: result.runId });
    assert.isTrue(bundle.ok);
    if (!bundle.ok) throw new Error("expected migration diagnostic bundle");
    assert.equal(
      bundle.bundle.schemaVersion,
      "literature-artifact-migration-diagnostic-bundle/v1",
    );
    assert.deepInclude(bundle.bundle.run, {
      runId: result.runId,
      state: "completed_with_attention",
      processedCount: 1,
    });
    assert.deepEqual(bundle.bundle.sets, [
      {
        candidateId: preview.candidates[0]?.candidateId,
        operationId: receipt?.operationId,
        ordinal: 1,
        outcome: "failed",
        diagnostics: receipt?.diagnostics,
      },
    ]);
    assert.deepEqual(bundle.bundle.authorities, [
      { operationId: receipt?.operationId, state: "unavailable" },
    ]);
    assert.equal(bundle.bundle.omittedSetCount, 0);
    assert.equal(bundle.bundle.runtime.context.runIds[0], result.runId);

    const unavailable = service.getPrimaryDiagnostic({ runId: result.runId });
    assert.deepInclude(unavailable, {
      candidateId: preview.candidates[0]?.candidateId,
      operationId: receipt?.operationId,
      ordinal: 1,
      outcome: "failed",
    });
    assert.equal(unavailable?.authority.state, "unavailable");

    await executeReservedMutation({
      scope: { ownerId: "dashboard:literature-artifact-migration:1" },
      operationId: receipt!.operationId,
      operation: "managed_note.apply_parent_set",
      semanticInput: { test: "migration-primary-diagnostic" },
      execute: async () => {
        throw new MutationAuthorityExecutionError(
          "failed",
          "execution_failed",
          "compensation",
          "retry_same_operation",
          {
            phase: "commit",
            recovery: "retry_same_operation",
            affectedCount: 2,
            residualCount: 0,
          },
          "managed note payload is ambiguous",
          [
            { kind: "item", ref: noteRef },
            {
              kind: "item",
              ref: { libraryId: 1, key: "CITATION-NOTE" },
            },
          ],
        );
      },
    });
    const settled = service.getPrimaryDiagnostic({ runId: result.runId });
    assert.deepInclude(settled, {
      candidateId: preview.candidates[0]?.candidateId,
      operationId: receipt?.operationId,
      ordinal: 1,
      outcome: "failed",
    });
    assert.deepInclude(settled?.authority, {
      state: "terminal",
      operation: "managed_note.apply_parent_set",
      outcome: "failed",
    });
    assert.deepInclude(settled?.authority.attempt, {
      status: "failed",
      code: "execution_failed",
      phase: "compensation",
      recovery: "retry_same_operation",
      message: "managed note payload is ambiguous",
      details: {
        phase: "commit",
        recovery: "retry_same_operation",
        affectedCount: 2,
        residualCount: 0,
      },
      affectedCount: 2,
      residualCount: 0,
    });
  });

  it("stores stable scan failure codes without raw host error details", async function () {
    const secret = "/private/library/raw-note.html";
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => {
          throw new Error(secret);
        },
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const result = await service.scan({ libraryId: 1 });
    assert.isFalse(result.ok);
    assert.notInclude(
      JSON.stringify(listLiteratureArtifactMigrationRuns({ limit: 10 })),
      secret,
    );
    assert.include(
      getLiteratureArtifactMigrationRun(
        listLiteratureArtifactMigrationRuns({ limit: 10 })[0]!.runId,
      )?.diagnostics,
      "scan_failed:migration_error",
    );
  });

  it("publishes bounded scan progress and stops before later source work", async function () {
    let continueScan: (() => void) | undefined;
    const stopped = new Promise<void>((resolve) => {
      continueScan = resolve;
    });
    let progressAllowedAfterStop = true;
    const publishedProgress: Array<{
      completed: number;
      total: number | null;
      candidateCount: number;
    }> = [];
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async ({ reportProgress }) => {
          assert.equal(
            reportProgress?.({ completed: 1, total: 3, candidateCount: 1 }),
            true,
          );
          assert.equal(
            reportProgress?.({ completed: 0, total: null, candidateCount: 0 }),
            true,
          );
          await stopped;
          progressAllowedAfterStop =
            reportProgress?.({ completed: 2, total: 3, candidateCount: 1 }) ??
            true;
          return [];
        },
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const scanning = service.scan({
      libraryId: 1,
      onProgress: (progress) => publishedProgress.push(progress),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const active = service.getActiveSnapshot();
    assert.deepInclude(active, {
      phase: "scanning",
      progress: { completed: 1, total: 3, candidateCount: 1 },
    });
    assert.isTrue(service.stop({ runId: active!.runId }).ok);
    continueScan?.();
    const result = await scanning;
    assert.isFalse(result.ok);
    if (result.ok) throw new Error("expected stopped scan");
    assert.equal(result.code, "stopped");
    assert.isFalse(progressAllowedAfterStop);
    assert.deepEqual(publishedProgress, [
      { completed: 1, total: 3, candidateCount: 1 },
      { completed: 1, total: 3, candidateCount: 1 },
    ]);
    assert.isNull(service.getActiveSnapshot());
  });

  it("persists an unclassified set failure and applies the next parent", async function () {
    const sets: LegacyArtifactSetInput[] = ["A", "B", "C"].map(
      (suffix, index) => ({
        libraryId: 1,
        parentRef: { libraryId: 1, key: `PARENT-${suffix}` },
        parentTitle: `Paper ${suffix}`,
        references: [
          { title: `Study ${index + 1}`, year: 2024, authors: ["Ada"] },
        ],
      }),
    );
    const appliedParents: string[] = [];
    const progress: Array<{
      completed: number;
      total: number | null;
      candidateCount: number;
      outcomes?: { applied: number; failed: number; attention: number };
    }> = [];
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => sets,
        applySet: async ({ parentRef, runId }) => {
          appliedParents.push(parentRef.key);
          if (parentRef.key === "PARENT-C") {
            assert.deepEqual(service.getActiveSnapshot()?.progress?.outcomes, {
              applied: 1,
              failed: 1,
              attention: 0,
            });
            assert.deepEqual(
              listLiteratureArtifactMigrationSets({ runId, limit: 10 }).map(
                ({ outcome }) => outcome,
              ),
              ["applied", "failed", "preview"],
            );
          }
          return parentRef.key === "PARENT-B"
            ? {
                outcome: "failed" as const,
                reason: "failed",
                diagnostics: [
                  "mutation:execution_failed",
                  "phase:commit",
                  "recovery:retry_same_operation",
                ],
              }
            : { outcome: "applied" as const };
        },
      },
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");

    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: preview.candidates.map(({ candidateId }) => candidateId),
      onProgress: (entry) => progress.push(entry),
    });

    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected a settled migration");
    assert.equal(result.state, "completed_with_attention");
    assert.equal(result.processedCount, 3);
    assert.equal(result.remainingCount, 0);
    assert.deepEqual(appliedParents, ["PARENT-A", "PARENT-B", "PARENT-C"]);
    assert.include(
      getLiteratureArtifactMigrationRun(result.runId)?.diagnostics,
      "mutation:execution_failed",
    );
    assert.deepEqual(
      progress.map(({ completed, total }) => ({ completed, total })),
      [
        { completed: 0, total: 3 },
        { completed: 1, total: 3 },
        { completed: 2, total: 3 },
        { completed: 3, total: 3 },
      ],
    );
    assert.deepEqual(
      progress.map(({ outcomes }) => outcomes),
      [
        { applied: 0, failed: 0, attention: 0 },
        { applied: 1, failed: 0, attention: 0 },
        { applied: 1, failed: 1, attention: 0 },
        { applied: 2, failed: 1, attention: 0 },
      ],
    );
    assert.deepEqual(
      listLiteratureArtifactMigrationSets({
        runId: result.runId,
        limit: 10,
      }).map(({ outcome }) => outcome),
      ["applied", "failed", "applied"],
    );
  });

  it("isolates parent repair and exceptions and stops only for an explicit run blocker", async function () {
    const scenarios = [
      {
        label: "repair-required",
        apply: () => ({
          outcome: "repair_required" as const,
          reason: "cleanup",
        }),
        receipt: "repair_required",
      },
      {
        label: "exception",
        apply: () => {
          throw new Error("candidate adapter interrupted");
        },
        receipt: "repair_required",
      },
      {
        label: "library-not-writable",
        apply: () => ({
          outcome: "failed" as const,
          runBlocker: "library_not_writable" as const,
        }),
        receipt: "failed",
        blocksRun: true,
      },
      {
        label: "authority-receipt-unavailable",
        apply: () => ({
          outcome: "repair_required" as const,
          runBlocker: "authority_receipt_unavailable" as const,
        }),
        receipt: "repair_required",
        blocksRun: true,
      },
      {
        label: "canceled",
        apply: () => ({
          outcome: "failed" as const,
          runBlocker: "canceled" as const,
        }),
        receipt: "failed",
        blocksRun: true,
      },
    ];
    for (const scenario of scenarios) {
      const appliedParents: string[] = [];
      const service = createLiteratureArtifactMigrationService({
        host: {
          scanLibrary: async () =>
            ["A", "B"].map((suffix, index) => ({
              libraryId: 1,
              parentRef: {
                libraryId: 1,
                key: `${scenario.label}-${suffix}`,
              },
              references: [
                {
                  title: `${scenario.label} ${index}`,
                  year: 2024,
                  authors: ["Ada"],
                },
              ],
            })),
          applySet: async ({ parentRef }) => {
            appliedParents.push(parentRef.key);
            return parentRef.key.endsWith("-A")
              ? scenario.apply()
              : { outcome: "applied" as const };
          },
        },
      });
      const preview = await service.scan({ libraryId: 1 });
      assert.isTrue(preview.ok);
      if (!preview.ok) throw new Error("expected migration preview");
      const result = await service.apply({
        scanOperationId: preview.operationId,
        candidateIds: preview.candidates.map(({ candidateId }) => candidateId),
      });
      assert.isTrue(result.ok);
      if (!result.ok) throw new Error("expected terminal migration result");
      assert.equal(
        result.state,
        scenario.blocksRun ? "failed" : "completed_with_attention",
        scenario.label,
      );
      assert.equal(
        result.remainingCount,
        scenario.blocksRun ? 1 : 0,
        scenario.label,
      );
      assert.deepEqual(
        appliedParents,
        scenario.blocksRun
          ? [`${scenario.label}-A`]
          : [`${scenario.label}-A`, `${scenario.label}-B`],
        scenario.label,
      );
      assert.deepEqual(
        service
          .listReceipts({ runId: result.runId })
          .map(({ outcome }) => outcome),
        [scenario.receipt, scenario.blocksRun ? "preview" : "applied"],
        scenario.label,
      );
    }
  });

  it("isolates an uncertain parent only while its authority receipt can be retained", async function () {
    const parents = ["FIRST", "SECOND"].map((key) => ({ libraryId: 1, key }));
    const broker = createFailClosedZoteroHostCapabilityBroker({
      library: {
        listItems: async () => ({
          items: parents.map((ref) => ({
            kind: "regular",
            ref,
            title: ref.key,
          })),
          hasMore: false,
          nextCursor: null,
        }),
        getItemNotes: async (parent) => ({
          notes: [
            { ref: { libraryId: parent.libraryId, key: `NOTE-${parent.key}` } },
          ],
          hasMore: false,
          nextCursor: null,
        }),
      },
    });
    for (const storageFailed of [false, true]) {
      const admitted: string[] = [];
      const service = createLiteratureArtifactMigrationService({
        host: createLiteratureArtifactMigrationHostFromZoteroBroker(broker, {
          localControl: {
            readLegacyForMigration: async () => ({
              kind: "legacy",
              html: '<span data-zs-payload="references-json"></span>',
              revision: "legacy-1",
              payloads: [
                {
                  payloadType: "references-json",
                  value: {
                    items: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
                  },
                },
              ],
            }),
            applyParentSet: async ({ operationId, parentRef }, scope) => {
              try {
                return await executeReservedMutation({
                  scope,
                  operationId,
                  operation: "managed_note.apply_parent_set",
                  semanticInput: { parentRef },
                  async execute() {
                    admitted.push(parentRef.key);
                    if (storageFailed) {
                      configurePluginMutationAuthorityStorageFaultForTests(
                        "terminal",
                      );
                    }
                    throw new MutationAuthorityExecutionError(
                      "unknown",
                      "execution_failed",
                      "verification",
                      "reconcile",
                      { phase: "verification", recovery: "reconcile" },
                      "The parent effect requires verification",
                    );
                  },
                });
              } finally {
                configurePluginMutationAuthorityStorageFaultForTests(undefined);
              }
            },
          },
        }),
      });
      const preview = await service.scan({ libraryId: 1 });
      if (!preview.ok) throw new Error(preview.code);
      const result = await service.apply({
        scanOperationId: preview.operationId,
        candidateIds: preview.candidates.map(({ candidateId }) => candidateId),
      });
      if (!result.ok) throw new Error(result.code);
      assert.deepEqual(
        admitted,
        storageFailed ? ["FIRST"] : ["FIRST", "SECOND"],
      );
      assert.equal(
        result.state,
        storageFailed ? "failed" : "completed_with_attention",
      );
      const receipts = service.listReceipts({ runId: result.runId });
      assert.deepEqual(
        receipts.map(({ outcome }) => outcome),
        storageFailed
          ? ["repair_required", "preview"]
          : ["repair_required", "repair_required"],
      );
      if (storageFailed)
        assert.equal(result.reason, "authority_receipt_unavailable");
    }
  });

  it("keeps candidate titles and diagnostics in durable history pages", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "PARENT" },
            parentTitle: "Durable paper title",
            references: [{ title: "Study", year: 2024, authors: ["Ada"] }],
          },
        ],
        applySet: async () => ({
          outcome: "failed" as const,
          diagnostics: ["mutation:execution_failed", "phase:commit"],
        }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: [preview.candidates[0]!.candidateId],
    });
    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected durable failed result");

    resetLiteratureArtifactMigrationRuntimeForTests();
    const page = service.listCandidatePage({ runId: result.runId });
    assert.equal(page.items[0]?.title, "Durable paper title");
    assert.deepEqual(page.items[0]?.diagnostics, [
      "mutation:execution_failed",
      "phase:commit",
    ]);
  });

  it("adds the durable title column to an existing migration receipt table", function () {
    const database = new DatabaseSync(":memory:");
    database.exec(`
      CREATE TABLE plugin_literature_artifact_migration_sets (
        run_id TEXT NOT NULL,
        candidate_id TEXT NOT NULL,
        operation_id TEXT NOT NULL DEFAULT '',
        ordinal INTEGER NOT NULL,
        parent_ref_json TEXT NOT NULL,
        refs_json TEXT NOT NULL DEFAULT '[]',
        basis_hash TEXT NOT NULL DEFAULT '',
        classification TEXT NOT NULL,
        outcome TEXT NOT NULL,
        reason_codes_json TEXT NOT NULL DEFAULT '[]',
        verified_count INTEGER NOT NULL DEFAULT 0,
        unresolved_count INTEGER NOT NULL DEFAULT 0,
        recovered_count INTEGER NOT NULL DEFAULT 0,
        dropped_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        diagnostics_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (run_id, candidate_id)
      );
    `);
    ensureLiteratureMigrationTablesSchema({
      run: (sql, params) => {
        database.prepare(sql).run(params || {});
      },
      all: (sql, params) =>
        database.prepare(sql).all(params || {}) as Record<string, unknown>[],
      get: (sql, params) =>
        (database.prepare(sql).get(params || {}) as Record<string, unknown>) ||
        null,
      transaction: (run) => run(),
      close: () => database.close(),
    });
    const columns = database
      .prepare("PRAGMA table_info(plugin_literature_artifact_migration_sets)")
      .all() as Array<{ name: string }>;
    assert.include(
      columns.map(({ name }) => name),
      "title",
    );
    database.close();
  });

  it("stores stable apply failure codes without raw host error details", async function () {
    const secret = "/private/library/raw-note.html";
    const set: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
    };
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [set],
        applySet: async () => {
          throw new Error(secret);
        },
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: [preview.candidates[0]!.candidateId],
    });
    if (!result.ok) throw new Error(result.code);
    assert.equal(result.state, "completed_with_attention");
    assert.notInclude(
      JSON.stringify(listLiteratureArtifactMigrationRuns({ limit: 10 })),
      secret,
    );
    assert.include(
      getLiteratureArtifactMigrationRun(preview.runId)?.diagnostics,
      "apply_failed:migration_error",
    );
    assert.deepInclude(
      listLiteratureArtifactMigrationSets({
        runId: preview.runId,
        limit: 10,
      })[0],
      {
        title: "",
        outcome: "repair_required",
        diagnostics: ["apply_failed:migration_error"],
      },
    );
  });

  it("persists one bounded set receipt and requires a fresh scan after restart", async function () {
    const set: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "PARENT" },
      references: [{ title: "A Study", year: 2024, authors: ["Ada Lovelace"] }],
    };
    let applied = 0;
    const host = {
      scanLibrary: async () => [set],
      applySet: async () => {
        applied += 1;
        return { outcome: "applied" as const };
      },
    };
    const first = createLiteratureArtifactMigrationService({ host });
    const preview = await first.scan({ libraryId: 1 });
    assert.equal(preview.migrationId, LITERATURE_ARTIFACT_MIGRATION_ID);
    assert.equal(
      preview.definitionVersion,
      LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
    );
    const result = await first.apply({
      scanOperationId: preview.operationId,
      candidateIds: preview.candidates.map(
        (candidate) => candidate.candidateId,
      ),
    });
    assert.equal(result.state, "completed");
    assert.equal(applied, 1);
    assert.equal(listLiteratureArtifactMigrationRuns({ limit: 10 }).length, 1);
    assert.equal(getLiteratureArtifactMigrationRun(result.runId)?.setCount, 1);

    const restarted = createLiteratureArtifactMigrationService({ host });
    const stale = await restarted.apply({
      scanOperationId: preview.operationId,
      candidateIds: preview.candidates.map(
        (candidate) => candidate.candidateId,
      ),
    });
    assert.equal(stale.code, "fresh_scan_required");
  });

  it("deduplicates and prioritizes validation evidence in candidate receipts", async function () {
    assert.equal(LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION, 8);
    const duplicate = { title: "Repeated", year: 2024, authors: ["Ada"] };
    const privateSummary = "private-summary-".repeat(5_000);
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "DIAGNOSTIC" },
            references: Array.from({ length: 25 }, () => ({ ...duplicate })),
            filePayloads: Array.from({ length: 25 }, (_unused, index) => ({
              payloadType: `future-managed-json-${index}`,
              value: {},
            })),
            citation: { summary: privateSummary, items: [] },
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });

    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("scan failed");
    const applied = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: [],
    });
    assert.isTrue(applied.ok);
    if (!applied.ok) throw new Error("expected skipped terminal receipt");
    const receipt = listLiteratureArtifactMigrationSets({
      runId: applied.runId,
      limit: 10,
    })[0];
    assert.equal(receipt?.outcome, "skipped");
    assert.isAtMost(receipt?.diagnostics.length || 0, 20);
    assert.match(receipt?.diagnostics[0] || "", /^blocking_issue:/u);
    const validation = receipt?.diagnostics.find((entry) =>
      entry.startsWith("validation_issue:"),
    );
    assert.isDefined(validation);
    const evidence = JSON.parse(validation!.slice("validation_issue:".length));
    assert.equal(evidence.path, "/summary");
    assert.equal(evidence.code, "schema_invalid");
    assert.equal(evidence.limit, 65_536);
    assert.equal(evidence.actual, privateSummary.length);
    assert.notInclude(receipt?.diagnostics.join(" ") || "", "private-summary");
  });

  it("pages runtime candidates and applies only the explicit selection", async function () {
    const ready = Array.from({ length: 26 }, (_unused, index) => ({
      libraryId: 1,
      parentRef: { libraryId: 1, key: `P${String(index).padStart(7, "0")}` },
      parentTitle: `Ready paper ${index + 1}`,
      references: [
        { title: `Ready reference ${index + 1}`, year: 2024, authors: ["Ada"] },
      ],
    }));
    const review: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "REVIEW01" },
      parentTitle: "Review paper",
      references: [
        {
          sourceReferenceId: "REF-A",
          title: "Alpha",
          year: 2020,
          authors: ["Alice"],
          url: "shared",
        },
      ],
      citation: {
        items: [
          {
            title: "Beta",
            year: 2021,
            authors: ["Bob"],
            url: "shared",
            mentions: [{ rawCitation: "Beta (2021)" }],
          },
        ],
      },
    };
    const blocked: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "BLOCK001" },
      parentTitle: "Blocked paper",
      filePayloads: [
        {
          payloadType: "references-json",
          value: { items: [{ title: "Blocked reference" }] },
        },
        { payloadType: "future-managed-json", value: { future: true } },
      ],
    };
    let applied = 0;
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [...ready, review, blocked],
        applySet: async () => {
          applied += 1;
          return { outcome: "applied" as const };
        },
      },
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");

    const first = service.listCandidatePage({
      runId: preview.runId,
      limit: 25,
    });
    assert.lengthOf(first.items, 25);
    assert.equal(first.page, 0);
    assert.equal(first.pageSize, 25);
    assert.equal(first.pageCount, 2);
    assert.deepEqual(first.summary, {
      total: 28,
      unfilteredTotal: 28,
      ready: 26,
      reviewRequired: 1,
      blocked: 1,
      selected: 26,
      pending: 2,
      skipped: 0,
      filteredSelected: 26,
      filteredSelectable: 26,
    });
    assert.equal(first.items[0]?.title, "Ready paper 1");
    assert.isTrue(first.items.every((candidate) => candidate.selected));
    const filtered = service.listCandidatePage({
      runId: preview.runId,
      query: { search: "Ready paper 1" },
      limit: 1,
    });
    assert.deepInclude(filtered.summary, { pending: 2, skipped: 0 });
    assert.isTrue(
      filtered.decisionGroups?.some(
        ({ reasonCode, pendingCandidateCount }) =>
          reasonCode === "unsupported_input" && pendingCandidateCount === 1,
      ),
    );

    const second = service.listCandidatePage({
      runId: preview.runId,
      limit: 25,
      page: 1,
    });
    assert.deepEqual(
      second.items.map(({ classification, selected }) => ({
        classification,
        selected,
      })),
      [
        { classification: "ready", selected: true },
        { classification: "review_required", selected: false },
        { classification: "blocked", selected: false },
      ],
    );
    const reviewCandidate = second.items[1]!;
    const blockedCandidate = second.items[2]!;
    for (const issue of reviewCandidate.issues) {
      const option = issue.options.find(
        (entry) =>
          entry.kind === "keep_unresolved" || entry.kind === "accept_recovery",
      );
      assert.isOk(option);
      assert.isTrue(
        service.resolveCandidateIssue({
          scanOperationId: preview.operationId,
          candidateId: reviewCandidate.candidateId,
          issueId: issue.issueId,
          optionId: option!.optionId,
        }).ok,
      );
    }
    assert.isTrue(
      service.setCandidateSelection({
        scanOperationId: preview.operationId,
        candidateId: reviewCandidate.candidateId,
        selected: true,
      }).ok,
    );
    const blockedSelection = service.setCandidateSelection({
      scanOperationId: preview.operationId,
      candidateId: blockedCandidate.candidateId,
      selected: true,
    });
    assert.isFalse(blockedSelection.ok);
    if (blockedSelection.ok)
      throw new Error("blocked candidate was selectable");
    assert.equal(blockedSelection.code, "candidate_not_selectable");
    const skipIssue = blockedCandidate.issues.find(
      ({ reasonCode }) => reasonCode === "unsupported_input",
    )!;
    const skipOption = skipIssue.options.find(
      ({ kind }) => kind === "skip_candidate",
    )!;
    assert.isTrue(
      service.resolveCandidateIssue({
        scanOperationId: preview.operationId,
        candidateId: blockedCandidate.candidateId,
        issueId: skipIssue.issueId,
        optionId: skipOption.optionId,
      }).ok,
    );

    const selected = service.listCandidatePage({
      runId: preview.runId,
      limit: 25,
      page: 1,
    });
    assert.equal(selected.summary.selected, 27);
    assert.deepInclude(selected.summary, { pending: 0, skipped: 1 });
    assert.isTrue(
      selected.decisionGroups?.every(
        ({ pendingCandidateCount }) => pendingCandidateCount === 0,
      ),
    );
    assert.isTrue(selected.items[1]?.selected);
    const result = await service.apply({
      scanOperationId: preview.operationId,
      migrationId: LITERATURE_ARTIFACT_MIGRATION_ID,
      definitionVersion: LITERATURE_ARTIFACT_MIGRATION_DEFINITION_VERSION,
    });
    assert.isTrue(result.ok);
    assert.equal(applied, 27);
  });

  it("resolves duplicate and linkage issues before approving a candidate", async function () {
    let appliedReferenceCount = 0;
    let appliedUnresolvedCount = 0;
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "PARENT" },
            parentTitle: "Needs review",
            references: [
              { title: "Same", year: 2024, authors: ["Ada"] },
              { title: "Same", year: 2024, authors: ["Ada"] },
            ],
            citation: { mentions: [{ rawCitation: "Unknown (2020)" }] },
          },
        ],
        applySet: async ({ candidate }) => {
          appliedReferenceCount =
            candidate.conversion.references.references.length;
          appliedUnresolvedCount =
            candidate.conversion.citation?.unresolved.length || 0;
          return { outcome: "applied" as const };
        },
      },
      candidateIdFactory: () => "candidate-1",
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const initial = service.listCandidatePage({ runId: preview.runId });
    const candidate = initial.items[0]!;
    assert.equal(candidate.classification, "blocked");
    assert.equal(candidate.disposition, "pending");

    const duplicate = candidate.issues.find(
      (issue) => issue.reasonCode === "duplicate_reference",
    )!;
    assert.deepEqual(duplicate.affectedItems, [
      { label: "Same", hint: "Same", detail: "title+year+authors" },
    ]);
    const initialLinkage = candidate.issues.find(
      (issue) => issue.reasonCode === "unresolved_linkage",
    )!;
    assert.lengthOf(initialLinkage.affectedItems || [], 1);
    assert.include(initialLinkage.affectedItems![0]!.label, "Unknown (2020)");

    const merged = duplicate.options.find(
      (option) => option.kind === "merge_duplicates",
    )!;
    assert.isTrue(
      service.resolveCandidateIssue({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        issueId: duplicate.issueId,
        optionId: merged.optionId,
      }).ok,
    );
    const afterDuplicate = service.listCandidatePage({ runId: preview.runId });
    assert.equal(afterDuplicate.items[0]?.classification, "review_required");

    const linkage = afterDuplicate.items[0]!.issues.find(
      (issue) => issue.reasonCode === "unresolved_linkage",
    )!;
    const drop = linkage.options.find(
      (option) => option.kind === "drop_unresolved",
    )!;
    assert.isTrue(
      service.resolveCandidateIssue({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        issueId: linkage.issueId,
        optionId: drop.optionId,
      }).ok,
    );
    const resolved = service.listCandidatePage({ runId: preview.runId });
    assert.equal(resolved.items[0]?.classification, "ready");
    const resolvedLinkage = resolved.items[0]!.issues.find(
      (issue) => issue.reasonCode === "unresolved_linkage",
    )!;
    assert.isUndefined(
      resolvedLinkage.affectedItems,
      "dropped unresolved mentions must clear the affected item list",
    );
    assert.isTrue(
      service.setCandidateSelection({
        scanOperationId: preview.operationId,
        candidateId: candidate.candidateId,
        selected: true,
      }).ok,
    );
    const result = await service.apply({
      scanOperationId: preview.operationId,
    });
    assert.isTrue(result.ok);
    assert.equal(appliedReferenceCount, 1);
    assert.equal(appliedUnresolvedCount, 0);
  });

  it("offers review when a duplicate resolution exposes a new size limit", async function () {
    const reference = { title: "Study", year: 2024, authors: ["Ada"] };
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "PARENT" },
            references: [
              { ...reference, sourceReferenceId: "a".repeat(96) },
              { ...reference, sourceReferenceId: "b" },
            ],
            citation: {
              items: Array.from({ length: 1_000 }, () => ({
                sourceReferenceId: "b",
                summary: "x".repeat(800),
              })),
            },
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const scan = await service.scan({ libraryId: 1 });
    if (!scan.ok) throw new Error("expected migration preview");
    const [candidate] = scan.candidates;
    assert.deepEqual(candidate.reasonCodes, ["duplicate_reference"]);
    const [duplicate] = candidate.issues;
    const decision = await service.resolveCandidateIssuesBulkAsync({
      scanOperationId: scan.operationId,
      reasonCode: duplicate.reasonCode,
      kind: "merge_duplicates",
    });
    assert.isTrue(decision.ok);

    const filtered = service.listCandidatePage({
      runId: scan.runId,
      query: { reasonCode: "invalid_canonical_artifact" },
    });
    assert.equal(filtered.summary.pending, 1);
    assert.equal(filtered.summary.selected, 0);
    assert.lengthOf(filtered.items, 1);
    const [preserved, discovered] = filtered.items[0].issues;
    assert.include(preserved, {
      issueId: duplicate.issueId,
      status: "resolved",
      decisionSource: "batch",
    });
    assert.include(discovered, {
      reasonCode: "invalid_canonical_artifact",
      status: "pending",
    });
    assert.deepEqual(
      discovered.options.map(({ kind }) => kind),
      ["skip_candidate"],
    );
    assert.isTrue(
      filtered.decisionGroups?.some(
        ({ reasonCode, pendingCandidateCount }) =>
          reasonCode === discovered.reasonCode && pendingCandidateCount === 1,
      ),
    );
  });

  it("offers only skip for damaged input and applies group policy across display filters", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "DAMAGED-1" },
            parentTitle: "Damaged one",
            references: [{ title: "Alpha", year: 2024, authors: ["Ada"] }],
            readErrors: ["digest-markdown: payload_read_failed"],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "DAMAGED-2" },
            parentTitle: "Damaged two",
            references: [{ title: "Beta", year: 2024, authors: ["Ada"] }],
            readErrors: ["read_failed"],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "DUP" },
            parentTitle: "Duplicate paper",
            references: [
              { title: "Same", year: 2024, authors: ["Ada"] },
              { title: "Same", year: 2024, authors: ["Ada"] },
            ],
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");

    const page = service.listCandidatePage({ runId: preview.runId });
    const damaged = page.items.find((item) => item.title === "Damaged one")!;
    assert.equal(damaged.classification, "blocked");
    const damagedIssue = damaged.issues.find(
      (issue) => issue.reasonCode === "damaged_input",
    )!;
    assert.deepEqual(
      damagedIssue.options.map((option) => option.kind),
      ["skip_candidate"],
    );
    assert.isFalse(damagedIssue.options[0]!.dataLoss);
    assert.deepEqual(damagedIssue.affectedItems, [
      { label: "digest-markdown: payload_read_failed" },
    ]);

    const batchDamaged = page.batchActions.find(
      (entry) => entry.reasonCode === "damaged_input",
    )!;
    assert.equal(batchDamaged.pendingCount, 2);
    assert.deepEqual(
      batchDamaged.kinds.map((entry) => entry.kind),
      ["skip_candidate"],
    );
    const batchDuplicate = page.batchActions.find(
      (entry) => entry.reasonCode === "duplicate_reference",
    )!;
    assert.equal(batchDuplicate.pendingCount, 1);

    const bulk = service.resolveCandidateIssuesBulk({
      scanOperationId: preview.operationId,
      reasonCode: "damaged_input",
      kind: "skip_candidate",
    });
    assert.isTrue(bulk.ok);
    if (!bulk.ok) throw new Error("expected bulk resolution");
    assert.equal(bulk.affected, 2);
    const after = service.listCandidatePage({ runId: preview.runId });
    assert.equal(
      after.items.find((item) => item.title === "Damaged one")?.disposition,
      "skip",
    );
    assert.equal(
      after.items.find((item) => item.title === "Damaged two")?.disposition,
      "skip",
    );
    assert.isUndefined(
      after.batchActions.find((entry) => entry.reasonCode === "damaged_input"),
    );

    const alreadyResolved = service.resolveCandidateIssuesBulk({
      scanOperationId: preview.operationId,
      reasonCode: "damaged_input",
      kind: "skip_candidate",
    });
    assert.isTrue(alreadyResolved.ok);
    if (!alreadyResolved.ok) throw new Error("expected bulk result");
    assert.equal(alreadyResolved.affected, 0);

    const scoped = service.resolveCandidateIssuesBulk({
      scanOperationId: preview.operationId,
      reasonCode: "duplicate_reference",
      kind: "merge_duplicates",
      query: { search: "no-such-paper" },
    });
    assert.isTrue(scoped.ok);
    if (!scoped.ok) throw new Error("expected scoped bulk result");
    assert.equal(scoped.affected, 1);

    const merged = service.resolveCandidateIssuesBulk({
      scanOperationId: preview.operationId,
      reasonCode: "duplicate_reference",
      kind: "merge_duplicates",
    });
    assert.isTrue(merged.ok);
    if (!merged.ok) throw new Error("expected merge bulk result");
    assert.equal(merged.affected, 0);
    assert.equal(
      service
        .listCandidatePage({ runId: preview.runId })
        .items.find((item) => item.title === "Duplicate paper")?.classification,
      "ready",
    );

    const stale = service.resolveCandidateIssuesBulk({
      scanOperationId: "missing-operation",
      reasonCode: "damaged_input",
      kind: "skip_candidate",
    });
    assert.isFalse(stale.ok);
    if (stale.ok) throw new Error("stale plan must fail");
    assert.equal(stale.code, "fresh_scan_required");
  });

  it("filters the complete runtime plan before pagination", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "READY" },
            parentTitle: "Ready paper",
            references: [{ title: "Ready", year: 2024, authors: ["Ada"] }],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "BLOCKED" },
            parentTitle: "Blocked paper",
            filePayloads: [
              {
                payloadType: "references-json",
                value: { items: [{ title: "Blocked" }] },
              },
              { payloadType: "future-managed-json", value: {} },
            ],
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const page = service.listCandidatePage({
      runId: preview.runId,
      query: {
        search: "blocked",
        classification: "blocked",
        reasonCode: "unsupported_input",
        disposition: "pending",
      },
    });
    assert.deepEqual(
      page.items.map((item) => item.title),
      ["Blocked paper"],
    );
    assert.equal(page.summary.total, 1);
    assert.equal(page.summary.unfilteredTotal, 2);
    assert.equal(page.summary.selected, 1);
    assert.include(page.availableReasons, "unsupported_input");
    assert.equal(page.page, 0);
    assert.equal(page.pageSize, 25);
    assert.equal(page.pageCount, 1);
    assert.equal(page.summary.filteredSelected, 0);
    assert.equal(page.summary.filteredSelectable, 0);
  });

  it("pages the runtime plan by zero-based page under an active filter", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "ALPHA" },
            parentTitle: "Alpha paper",
            references: [{ title: "Alpha", year: 2024, authors: ["Ada"] }],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "BETA" },
            parentTitle: "Beta paper",
            references: [{ title: "Beta", year: 2024, authors: ["Ada"] }],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "BLOGS" },
            parentTitle: "Blogs paper",
            references: [{ title: "Blogs", year: 2024, authors: ["Ada"] }],
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    service.setCandidateFilterSelection({
      scanOperationId: preview.operationId,
      selected: false,
    });

    const first = service.listCandidatePage({
      runId: preview.runId,
      limit: 2,
      page: 0,
      query: { search: "paper" },
    });
    assert.equal(first.page, 0);
    assert.equal(first.pageSize, 2);
    assert.equal(first.pageCount, 2);
    assert.equal(first.summary.total, 3);
    assert.equal(first.summary.filteredSelected, 0);
    assert.equal(first.summary.filteredSelectable, 3);
    assert.deepEqual(
      first.items.map((item) => item.title),
      ["Alpha paper", "Beta paper"],
    );

    const second = service.listCandidatePage({
      runId: preview.runId,
      limit: 2,
      page: 1,
      query: { search: "paper" },
    });
    assert.deepEqual(
      second.items.map((item) => item.title),
      ["Blogs paper"],
    );
    assert.equal(second.summary.filteredSelected, 0);

    const clamped = service.listCandidatePage({
      runId: preview.runId,
      limit: 2,
      page: -3,
    });
    assert.equal(clamped.page, 0);
    const last = service.listCandidatePage({
      runId: preview.runId,
      limit: 2,
      page: 9,
    });
    assert.equal(last.page, 1);
    assert.lengthOf(last.items, 1);
  });

  it("pages original issue items after decisions and rejects unrelated identities", async function () {
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "DUPLICATES" },
            parentTitle: "Duplicate references",
            references: Array.from({ length: 31 }, (_, index) => ({
              title: `Repeated ${index + 1}`,
              year: 2024,
              authors: [`Author ${index + 1}`],
              DOI: "10.1234/shared",
            })),
          },
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const candidate = preview.candidates[0]!;
    const issue = candidate.issues.find(
      (entry) => entry.reasonCode === "duplicate_reference",
    );
    assert.isOk(issue);

    const args = {
      scanOperationId: preview.operationId,
      candidateId: candidate.candidateId,
      issueId: issue!.issueId,
    };
    const first = service.listIssueItemsPage({ ...args, page: 0 });
    assert.isTrue(first.ok);
    if (!first.ok) throw new Error("expected first issue page");
    assert.equal(first.total, 30);
    assert.equal(first.pageCount, 2);
    assert.lengthOf(first.items, 25);
    assert.equal(first.items[0]?.label, "Repeated 2");
    assert.equal(first.items[23]?.label, "Repeated 25");

    const option = issue!.options.find(
      (entry) => entry.kind === "merge_duplicates",
    );
    assert.isOk(option);
    assert.isTrue(
      service.resolveCandidateIssue({ ...args, optionId: option!.optionId }).ok,
    );
    const second = service.listIssueItemsPage({ ...args, page: 1 });
    assert.isTrue(second.ok);
    if (!second.ok) throw new Error("expected second issue page");
    assert.equal(second.total, 30);
    assert.lengthOf(second.items, 5);
    assert.equal(second.items[0]?.label, "Repeated 27");
    assert.equal(second.items[3]?.label, "Repeated 30");
    assert.equal(second.items[4]?.label, "Repeated 31");
    assert.equal(
      new Set([...first.items, ...second.items].map(({ label }) => label)).size,
      30,
    );

    for (const page of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const normalized = service.listIssueItemsPage({ ...args, page });
      assert.isTrue(normalized.ok);
      if (normalized.ok) assert.equal(normalized.page, 0);
    }

    for (const invalid of [
      { ...args, scanOperationId: "other-scan" },
      { ...args, candidateId: "other-candidate" },
      { ...args, issueId: "other-issue" },
    ]) {
      assert.isFalse(service.listIssueItemsPage({ ...invalid, page: 0 }).ok);
    }
    resetLiteratureArtifactMigrationRuntimeForTests();
    const reset = service.listIssueItemsPage({ ...args, page: 0 });
    assert.isFalse(reset.ok);
    if (!reset.ok) assert.equal(reset.code, "fresh_scan_required");
  });

  it("bulk select only marks ready resolved candidates inside the current filter", async function () {
    const review: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "REVIEW" },
      parentTitle: "Review paper",
      references: [
        { title: "Same", year: 2024, authors: ["Ada"] },
        { title: "Same", year: 2024, authors: ["Ada"] },
      ],
    };
    const blocked: LegacyArtifactSetInput = {
      libraryId: 1,
      parentRef: { libraryId: 1, key: "BLOCKED" },
      parentTitle: "Blocked paper",
      filePayloads: [
        {
          payloadType: "references-json",
          value: { items: [{ title: "Blocked" }] },
        },
        { payloadType: "future-managed-json", value: {} },
      ],
    };
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => [
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "ALPHA" },
            parentTitle: "Alpha paper",
            references: [{ title: "Alpha", year: 2024, authors: ["Ada"] }],
          },
          {
            libraryId: 1,
            parentRef: { libraryId: 1, key: "BETA" },
            parentTitle: "Beta paper",
            references: [{ title: "Beta", year: 2024, authors: ["Ada"] }],
          },
          review,
          blocked,
        ],
        applySet: async () => ({ outcome: "applied" as const }),
      },
      candidateIdFactory: (ordinal) => `candidate-${ordinal}`,
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    service.setCandidateFilterSelection({
      scanOperationId: preview.operationId,
      selected: false,
    });

    const all = service.setCandidateFilterSelection({
      scanOperationId: preview.operationId,
      selected: true,
    });
    assert.isTrue(all.ok);
    if (!all.ok) throw new Error("expected bulk selection");
    assert.equal(all.affected, 2);
    const page = service.listCandidatePage({ runId: preview.runId });
    const dispositions = Object.fromEntries(
      page.items.map((item) => [item.title, item.disposition]),
    );
    assert.equal(dispositions["Alpha paper"], "include");
    assert.equal(dispositions["Beta paper"], "include");
    assert.equal(dispositions["Review paper"], "skip");
    assert.equal(dispositions["Blocked paper"], "skip");
    assert.equal(page.summary.selected, 2);
    assert.equal(page.summary.filteredSelected, 2);
    assert.equal(page.summary.filteredSelectable, 2);

    const filtered = service.setCandidateFilterSelection({
      scanOperationId: preview.operationId,
      selected: false,
      query: { search: "alpha" },
    });
    assert.isTrue(filtered.ok);
    if (!filtered.ok) throw new Error("expected filtered bulk deselection");
    assert.equal(filtered.affected, 1);
    const after = service.listCandidatePage({ runId: preview.runId });
    assert.equal(after.summary.selected, 1);
    const alpha = after.items.find((item) => item.title === "Alpha paper");
    assert.equal(alpha?.disposition, "skip");
    const beta = after.items.find((item) => item.title === "Beta paper");
    assert.equal(beta?.disposition, "include");

    const stale = service.setCandidateFilterSelection({
      scanOperationId: "missing-operation",
      selected: true,
    });
    assert.isFalse(stale.ok);
    if (stale.ok) throw new Error("stale operation must not bulk select");
    assert.equal(stale.code, "fresh_scan_required");
  });

  it("pages durable receipts by zero-based page with SQL offsets", async function () {
    const sets: LegacyArtifactSetInput[] = Array.from(
      { length: 3 },
      (_, index) => ({
        libraryId: 1,
        parentRef: { libraryId: 1, key: `PARENT-${index + 1}` },
        parentTitle: `Study ${index + 1}`,
        references: [
          { title: `Study ${index + 1}`, year: 2024, authors: ["Ada"] },
        ],
      }),
    );
    const service = createLiteratureArtifactMigrationService({
      host: {
        scanLibrary: async () => sets,
        applySet: async () => ({ outcome: "applied" as const }),
      },
    });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: preview.candidates.map(
        (candidate) => candidate.candidateId,
      ),
    });
    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected migration result");

    const first = service.listCandidatePage({
      runId: result.runId,
      limit: 2,
      page: 0,
    });
    assert.equal(first.page, 0);
    assert.equal(first.pageSize, 2);
    assert.equal(first.pageCount, 2);
    assert.lengthOf(first.items, 2);
    assert.equal(first.summary.total, 3);
    assert.equal(first.summary.filteredSelected, 0);
    assert.equal(first.summary.filteredSelectable, 0);

    const second = service.listCandidatePage({
      runId: result.runId,
      limit: 2,
      page: 1,
    });
    assert.equal(second.page, 1);
    assert.lengthOf(second.items, 1);
    assert.equal(second.items[0]?.title, "Study 3");

    const offsetRows = listLiteratureArtifactMigrationSets({
      runId: result.runId,
      limit: 2,
      offset: 2,
    });
    assert.lengthOf(offsetRows, 1);
    assert.equal(offsetRows[0]?.title, "Study 3");
  });

  it("continues every retryable set across durable receipt pages", async function () {
    const sets: LegacyArtifactSetInput[] = Array.from(
      { length: 101 },
      (_, index) => ({
        libraryId: 1,
        parentRef: { libraryId: 1, key: `PARENT-${index + 1}` },
        references: [
          { title: `Study ${index + 1}`, year: 2024, authors: ["Ada"] },
        ],
      }),
    );
    let continuedParentCount = 0;
    const host = {
      scanLibrary: async (args: {
        parentRefs?: MigrationPortableItemRef[];
      }) => {
        if (args.parentRefs) continuedParentCount = args.parentRefs.length;
        return args.parentRefs
          ? sets.filter((set) =>
              args.parentRefs!.some(
                (ref) =>
                  ref.libraryId === set.parentRef.libraryId &&
                  ref.key === set.parentRef.key,
              ),
            )
          : sets;
      },
      applySet: async () => ({ outcome: "changed_since_scan" as const }),
    };
    const service = createLiteratureArtifactMigrationService({ host });
    const preview = await service.scan({ libraryId: 1 });
    assert.isTrue(preview.ok);
    if (!preview.ok) throw new Error("expected migration preview");
    const result = await service.apply({
      scanOperationId: preview.operationId,
      candidateIds: preview.candidates.map(
        (candidate) => candidate.candidateId,
      ),
    });
    assert.isTrue(result.ok);
    if (!result.ok) throw new Error("expected migration result");
    const continued = await service.continue({ runId: result.runId });
    assert.isTrue(continued.ok);
    assert.equal(continuedParentCount, 101);
  });

  for (const reason of ["user_stopped", "host_shutdown"] as const) {
    it(`stops between sets on ${reason} and pages durable receipts`, async function () {
      const sets: LegacyArtifactSetInput[] = [
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "PARENT-A" },
          references: [{ title: "A Study", year: 2024, authors: ["Ada"] }],
        },
        {
          libraryId: 1,
          parentRef: { libraryId: 1, key: "PARENT-B" },
          references: [{ title: "B Study", year: 2023, authors: ["Grace"] }],
        },
      ];
      let releaseFirst: (() => void) | undefined;
      const firstSetStarted = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let applied = 0;
      const host = {
        scanLibrary: async () => sets,
        applySet: async ({ parentRef }: { parentRef: { key: string } }) => {
          applied += 1;
          if (parentRef.key === "PARENT-A") {
            await firstSetStarted;
          }
          return { outcome: "applied" as const };
        },
      };
      const service = createLiteratureArtifactMigrationService({ host });
      const preview = await service.scan({ libraryId: 1 });
      const applying = service.apply({
        scanOperationId: preview.operationId,
        candidateIds: preview.candidates.map(
          (candidate) => candidate.candidateId,
        ),
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      const busy = await service.scan({ libraryId: 1 });
      assert.equal(busy.ok, false);
      if (busy.ok) throw new Error("expected active migration gate");
      assert.equal(busy.code, "busy");
      assert.equal(
        service.stop({
          runId: preview.runId,
          ...(reason === "host_shutdown" ? { reason } : {}),
        }).ok,
        true,
      );
      releaseFirst?.();
      const result = await applying;
      assert.equal(result.ok, true);
      if (!result.ok) throw new Error("expected migration result");
      assert.equal(result.state, "completed_with_attention");
      assert.equal(result.reason, reason);
      assert.equal(result.processedCount, 1);
      assert.equal(result.remainingCount, 1);
      assert.equal(applied, 1);
      const firstPage = service.listReceiptsPage({
        runId: preview.runId,
        limit: 1,
      });
      assert.equal(firstPage.items.length, 1);
      assert.isString(firstPage.nextCursor);
      const secondPage = service.listReceiptsPage({
        runId: preview.runId,
        limit: 1,
        cursor: firstPage.nextCursor || undefined,
      });
      assert.equal(secondPage.items.length, 1);
      assert.notEqual(firstPage.items[0]?.operationId, preview.operationId);
      assert.notEqual(
        firstPage.items[0]?.operationId,
        secondPage.items[0]?.operationId,
      );
      assert.equal(
        listLiteratureArtifactMigrationSets({ runId: preview.runId, limit: 10 })
          .length,
        2,
      );
    });
  }
});
