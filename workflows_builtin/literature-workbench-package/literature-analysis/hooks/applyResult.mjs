import { upsertLiteratureDigestGeneratedNotes } from "../../lib/literatureDigestNotes.mjs";
import { applyLiteratureDigestSidecar } from "../../lib/literatureDigestSidecar.mjs";
import { extractRepresentativeImageLocator } from "../../lib/representativeImage.mjs";
import {
  appendSkillDiagnosticsToResult,
  collectSkillOutputDiagnostics,
} from "../../lib/resultOutput.mjs";
import {
  measureWorkflowTestSpan,
  portableItemRef,
  requireHostApi,
  resolveAttachmentPath,
  withPackageRuntimeScope,
} from "../../lib/runtime.mjs";
import { collectStatusTransitionDiagnostics } from "../../lib/statusTransition.mjs";
import { filterReferencesForDigestApply } from "../../lib/referenceQualityGate.mjs";
import {
  parseImportedReferencesArtifact,
  parseImportedCitationArtifact,
  parseImportedScoreArtifact,
} from "../../lib/importSchemas.mjs";

function normalizePathForCompare(targetPath) {
  const text = String(targetPath || "").trim();
  if (!text) {
    return "";
  }
  return text
    .replace(/^file:\/\/+/, "")
    .replaceAll("\\", "/")
    .replace(/\/+/g, "/");
}

function getBaseNameFromPath(targetPath) {
  const normalized = normalizePathForCompare(targetPath);
  if (!normalized) {
    return "";
  }
  const parts = normalized.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1].toLowerCase() : "";
}

function resolveBundleEntryPath(rawPath, fallbackPath) {
  const normalizedRaw = normalizePathForCompare(rawPath);
  const normalizedFallback = normalizePathForCompare(fallbackPath);
  const candidates = [];
  const seen = new Set();

  const addCandidate = (value) => {
    const normalized = normalizePathForCompare(value);
    if (!normalized || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    candidates.push(normalized);
  };

  addCandidate(normalizedRaw);
  const lowered = normalizedRaw.toLowerCase();
  for (const marker of ["/uploads/", "/artifacts/", "/result/", "/bundle/"]) {
    const index = lowered.lastIndexOf(marker);
    if (index >= 0) {
      addCandidate(normalizedRaw.slice(index + 1));
    }
  }
  addCandidate(normalizedFallback);
  return candidates;
}

async function readBundleTextWithPathFallback(args) {
  const candidates = resolveBundleEntryPath(args.rawPath, args.fallbackPath);
  let lastError = null;
  for (const candidate of candidates) {
    try {
      const text = await args.bundleReader.readText(candidate);
      return {
        entryPath: candidate,
        text,
      };
    } catch (error) {
      lastError = error;
    }
  }
  const reason = String(
    lastError && lastError.message ? lastError.message : lastError || "unknown",
  );
  throw new Error(
    `[${args.fieldName}] bundle entry not found; raw_path=${normalizePathForCompare(args.rawPath) || "<empty>"}; candidates=${JSON.stringify(candidates)}; fallback=${normalizePathForCompare(args.fallbackPath) || "<empty>"}; last_error=${reason}`,
  );
}

function getResultArtifactPath(result, key) {
  if (!result || typeof result !== "object") {
    return "";
  }
  return (
    String(result?.[key] || "").trim() ||
    String(result?.data?.[key] || "").trim()
  );
}

function resolveWorkflowParameter(args) {
  const requestSteps = Array.isArray(args?.request?.steps)
    ? args.request.steps
    : [];
  const nestedRequestSteps = Array.isArray(args?.request?.request?.json?.steps)
    ? args.request.request.json.steps
    : [];
  const candidates = [
    args?.request?.parameter,
    requestSteps.find((step) => step?.id === "digest")?.parameter,
    args?.request?.request?.json?.parameter,
    nestedRequestSteps.find((step) => step?.id === "digest")?.parameter,
    args?.runResult?.resultJson?.parameter,
  ];
  for (const candidate of candidates) {
    if (
      candidate &&
      typeof candidate === "object" &&
      !Array.isArray(candidate)
    ) {
      return candidate;
    }
  }
  return {};
}

function findGeneratedNote(notes, targetKind) {
  return (Array.isArray(notes) ? notes : []).find(
    (note) => note.kind === "managed" && note.noteKind === targetKind,
  ) || null;
}

function findReferencesNote(notes) {
  return findGeneratedNote(notes, "references");
}

function findDigestNote(notes) {
  return findGeneratedNote(notes, "digest");
}

function findCitationAnalysisNote(notes) {
  return findGeneratedNote(notes, "citation-analysis");
}

function findLiteratureScoreNote(notes) {
  return findGeneratedNote(notes, "literature-score");
}

const LITERATURE_MATCHING_METADATA_SCHEMA = "literature_matching_metadata.v1";
const LITERATURE_MATCHING_METADATA_ARRAY_LIMITS = {
  key_terms: 12,
  methods: 8,
  problems: 8,
  datasets: 8,
  exclude_terms: 6,
};

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeMetadataStringArray(value, fieldName, limit) {
  if (!Array.isArray(value)) {
    throw new Error(`literature_matching_metadata.${fieldName} must be array`);
  }
  if (value.length > limit) {
    throw new Error(
      `literature_matching_metadata.${fieldName} must contain at most ${limit} items`,
    );
  }
  const seen = new Set();
  const items = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (typeof item !== "string") {
      throw new Error(
        `literature_matching_metadata.${fieldName}[${index}] must be string`,
      );
    }
    const normalized = item.trim().replace(/\s+/g, " ");
    if (!normalized) {
      continue;
    }
    const key = normalized.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push(normalized);
  }
  return items;
}

function normalizeLiteratureMatchingMetadataPayload(value) {
  if (!isPlainObject(value)) {
    throw new Error("literature_matching_metadata must be object");
  }
  if (value.schema !== LITERATURE_MATCHING_METADATA_SCHEMA) {
    throw new Error(
      `literature_matching_metadata.schema must be ${LITERATURE_MATCHING_METADATA_SCHEMA}`,
    );
  }
  const allowed = new Set([
    "schema",
    ...Object.keys(LITERATURE_MATCHING_METADATA_ARRAY_LIMITS),
  ]);
  const extraKeys = Object.keys(value).filter((key) => !allowed.has(key));
  if (extraKeys.length > 0) {
    throw new Error(
      `literature_matching_metadata contains unsupported keys: ${extraKeys.join(", ")}`,
    );
  }
  const payload = {
    schema: LITERATURE_MATCHING_METADATA_SCHEMA,
  };
  for (const [fieldName, limit] of Object.entries(
    LITERATURE_MATCHING_METADATA_ARRAY_LIMITS,
  )) {
    if (!(fieldName in value)) {
      throw new Error(
        `literature_matching_metadata missing required key: ${fieldName}`,
      );
    }
    payload[fieldName] = normalizeMetadataStringArray(
      value[fieldName],
      fieldName,
      limit,
    );
  }
  return payload;
}

async function readLiteratureMatchingMetadataArtifact(args) {
  try {
    const resolved = await readArtifactText({
      resultContext: args.resultContext,
      bundleReader: args.bundleReader,
      fieldName: "literature_matching_metadata_path",
      rawPath: getResultArtifactPath(
        args.result,
        "literature_matching_metadata_path",
      ),
      fallbackPath: "artifacts/literature_matching_metadata.json",
    });
    const payload = normalizeLiteratureMatchingMetadataPayload(
      JSON.parse(resolved.text),
    );
    return {
      payload,
      entryPath: resolved.entryPath,
      warning: "",
    };
  } catch (error) {
    return {
      payload: null,
      entryPath: "",
      warning: String(
        error?.message || error || "literature matching metadata unavailable",
      ),
    };
  }
}

function appendRepresentativeImageApplyLog(args) {
  try {
    const hostApi = requireHostApi(args.runtime);
    const appendRuntimeLog = hostApi?.logging?.appendRuntimeLog;
    if (typeof appendRuntimeLog !== "function") {
      return;
    }
    const requested = args.locator?.status === "selected";
    const status = String(
      args.result?.status || (requested ? "missing" : "none"),
    ).trim();
    if (!requested && status === "none") {
      return;
    }
    const reason = String(args.result?.reason || "").trim();
    const warning = String(args.result?.warning || "").trim();
    const failed = requested && status !== "embedded" && status !== "none";
    appendRuntimeLog({
      level: failed ? "warn" : "info",
      operation: "representative-image",
      stage: `representative-image-${status || "unknown"}`,
      message:
        failed && reason
          ? `representative image ${status}: ${reason}`
          : `representative image ${status || "unknown"}`,
      details: {
        requested,
        status,
        reason,
        warning,
        locator: args.locator || null,
        sourceAttachmentRefs: args.sourceAttachmentRefs || [],
        digestNoteId: args.digestNote?.id || null,
        digestNoteKey: String(args.digestNote?.key || "").trim(),
        attachmentKey: String(args.result?.attachmentKey || "").trim(),
        sourcePath: String(args.result?.sourcePath || "").trim(),
        imagePath: String(args.result?.imagePath || "").trim(),
      },
    });
  } catch {
    // Runtime logging is diagnostic-only and must not affect apply-result.
  }
}

async function readResultJson({ resultContext, bundleReader }) {
  if (
    resultContext &&
    typeof resultContext === "object" &&
    "resultJson" in resultContext
  ) {
    return resultContext.resultJson;
  }
  const resultJsonText = await bundleReader.readText("result/result.json");
  return JSON.parse(resultJsonText);
}

async function readArtifactText(args) {
  if (
    args.resultContext &&
    typeof args.resultContext.readArtifactText === "function"
  ) {
    return args.resultContext.readArtifactText({
      fieldName: args.fieldName,
      rawPath: args.rawPath,
      fallbackPath: args.fallbackPath,
    });
  }
  return readBundleTextWithPathFallback({
    bundleReader: args.bundleReader,
    fieldName: args.fieldName,
    rawPath: args.rawPath,
    fallbackPath: args.fallbackPath,
  });
}

function collectSourceAttachmentRefsFromRequest(request) {
  if (!request || typeof request !== "object") {
    return [];
  }
  const refs = Array.isArray(request.sourceAttachmentRefs)
    ? request.sourceAttachmentRefs
    : [];
  const seen = new Set();
  return refs.reduce((result, value) => {
    try {
      const ref = portableItemRef(value);
      const identity = `${ref.libraryId}:${ref.key}`;
      if (!seen.has(identity)) {
        seen.add(identity);
        result.push(ref);
      }
    } catch {
      // Ignore malformed refs; the final source adapter reports no source.
    }
    return result;
  }, []);
}

function resolveSourceAttachmentItemKey(request) {
  return collectSourceAttachmentRefsFromRequest(request)[0]?.key || "";
}

async function applyResultImpl({
  parent,
  bundleReader,
  resultContext,
  request,
  runResult,
  runtime,
}) {
  const result = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readResultJson",
    {},
    () => readResultJson({ resultContext, bundleReader }),
  );
  const skillOutputDiagnostics = collectSkillOutputDiagnostics(result);
  const skillError = skillOutputDiagnostics.skill_diagnostics?.error;
  const code = typeof skillError?.code === "string" ? skillError.code.trim() : "";
  const message =
    typeof skillError?.message === "string" ? skillError.message.trim() : "";
  if (code && message) {
    throw Object.assign(new Error(`[${code}] ${message}`), { code });
  }

  const parentItem = (
    await requireHostApi(runtime).library.getItemDetail(portableItemRef(parent))
  ).item;
  const workflowParameter = resolveWorkflowParameter({ request, runResult });
  const scoreOnly = workflowParameter.score_only === true;
  const sourceAttachmentRefs = collectSourceAttachmentRefsFromRequest(request);
  if (sourceAttachmentRefs.length === 0) {
    throw new Error(
      "literature-analysis applyResult requires one source attachment ref",
    );
  }
  const sourceAttachmentPaths = await Promise.all(
    sourceAttachmentRefs.map((ref) => resolveAttachmentPath(ref, runtime)),
  );
  const representativeImageLocator = extractRepresentativeImageLocator(result);

  const literatureScoreResolved = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readLiteratureScoreArtifact",
    {},
    () =>
      readArtifactText({
        resultContext,
        bundleReader,
        fieldName: "literature_score_path",
        rawPath: getResultArtifactPath(result, "literature_score_path"),
        fallbackPath: "artifacts/literature_score.json",
      }),
  );
  const literatureScorePayload = parseImportedScoreArtifact(
    JSON.parse(literatureScoreResolved.text),
  );

  if (scoreOnly) {
    const applied = await upsertLiteratureDigestGeneratedNotes({
      runtime,
      parentItem,
      literatureScore: { payload: literatureScorePayload },
    });
    const statusWarnings = [];
    let statusTransition;
    try {
      const transition = requireHostApi(runtime)?.statusTags?.transition;
      if (typeof transition !== "function") {
        throw new Error("literature-analysis statusTags API is unavailable");
      }
      statusTransition = await transition({
        item: parentItem,
        remove: ["need-analysis"],
      });
      statusWarnings.push(
        ...collectStatusTransitionDiagnostics(
          statusTransition,
          "literature_analysis_status_transition_failed",
        ),
      );
    } catch (error) {
      statusWarnings.push({
        code: "literature_analysis_status_transition_failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return appendSkillDiagnosticsToResult(
      {
        ...applied,
        mode: "score-only",
        partial: statusWarnings.length > 0,
        status_transition: statusTransition,
        status_warnings: statusWarnings,
      },
      skillOutputDiagnostics,
    );
  }

  const digestResolved = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readDigestArtifact",
    {},
    () =>
      readArtifactText({
        resultContext,
        bundleReader,
        fieldName: "digest_path",
        rawPath: getResultArtifactPath(result, "digest_path"),
        fallbackPath: "artifacts/digest.md",
      }),
  );
  const referencesResolved = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readReferencesArtifact",
    {},
    () =>
      readArtifactText({
        resultContext,
        bundleReader,
        fieldName: "references_path",
        rawPath: getResultArtifactPath(result, "references_path"),
        fallbackPath: "artifacts/references.json",
      }),
  );
  const citationAnalysisResolved = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readCitationArtifact",
    {},
    () =>
      readArtifactText({
        resultContext,
        bundleReader,
        fieldName: "citation_analysis_path",
        rawPath: getResultArtifactPath(result, "citation_analysis_path"),
        fallbackPath: "artifacts/citation_analysis.json",
      }),
  );
  const literatureMatchingMetadataResolved = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:readLiteratureMatchingMetadataArtifact",
    {},
    () =>
      readLiteratureMatchingMetadataArtifact({
        resultContext,
        bundleReader,
        result,
      }),
  );

  const referencesPayload = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:validateReferencesArtifact",
    {},
    async () => {
      const parsed = parseImportedReferencesArtifact(
        JSON.parse(referencesResolved.text),
      );
      const quality = filterReferencesForDigestApply(parsed.references);
      return {
        payload: {
          ...parsed,
          references: quality.accepted,
        },
        quality: quality.summary,
        rejectedSourceReferenceIds: new Set(
          quality.rejected.map((entry) => parsed.references[entry.index].sourceReferenceId),
        ),
      };
    },
  );
  const citationPayload = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:validateCitationArtifact",
    {},
    async () => {
      const parsed = parseImportedCitationArtifact(JSON.parse(citationAnalysisResolved.text));
      const rejected = referencesPayload.rejectedSourceReferenceIds;
      if (!rejected.size) return parsed;
      return {
        ...parsed,
        items: parsed.items.filter((entry) => !rejected.has(entry.sourceReferenceId)),
        timeline: Object.fromEntries(
          Object.entries(parsed.timeline).map(([bucket, value]) => [bucket, {
            ...value,
            sourceReferenceIds: value.sourceReferenceIds.filter((id) => !rejected.has(id)),
          }]),
        ),
      };
    },
  );
  const sourceAttachmentItemKey = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:resolveSourceAttachment",
    {},
    () => resolveSourceAttachmentItemKey(request),
  );

  const applied = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:writeGeneratedNotes",
    {},
    () =>
      upsertLiteratureDigestGeneratedNotes({
        runtime,
        parentItem,
        digest: {
          payload: {
            content: digestResolved.text,
          },
          literatureMatchingMetadata:
            literatureMatchingMetadataResolved.payload || undefined,
          sourceAttachmentItemKey,
          ...(representativeImageLocator
            ? {
                representativeImage: {
                  locator: representativeImageLocator,
                  sourcePaths: sourceAttachmentPaths,
                },
              }
            : {}),
        },
        references: {
          payload: referencesPayload.payload,
        },
        citationAnalysis: {
          payload: citationPayload,
        },
        literatureScore: {
          payload: literatureScorePayload,
        },
      }),
  );
  const digestNote = findDigestNote(applied?.notes);
  const referencesNote = findReferencesNote(applied?.notes);
  const citationAnalysisNote = findCitationAnalysisNote(applied?.notes);
  const literatureScoreNote = findLiteratureScoreNote(applied?.notes);
  const sidecarApply = await measureWorkflowTestSpan(
    "executeApplyResult:literatureDigest:applySidecar",
    {},
    () =>
      applyLiteratureDigestSidecar({
        runtime,
        parentItem,
        digestNote,
        referencesNote,
        citationAnalysisNote,
        literatureScoreNote,
        digestText: digestResolved.text,
        digestEntryPath: digestResolved.entryPath,
        referencesEntryPath: referencesResolved.entryPath,
        citationAnalysisEntryPath: citationAnalysisResolved.entryPath,
        referencesPayload: referencesPayload.payload,
        citationAnalysisPayload: citationAnalysisNote?.payload,
        literatureScorePayload,
        literatureMatchingMetadata: literatureMatchingMetadataResolved.payload,
      }),
  );
  const representativeImage = applied?.representative_image || {
    status: "none",
  };
  appendRepresentativeImageApplyLog({
    runtime,
    locator: representativeImageLocator,
    result: representativeImage,
    sourceAttachmentRefs,
    digestNote,
  });
  const appliedWithRepresentativeImage = {
    ...applied,
    representative_image: representativeImage,
    reference_quality: referencesPayload.quality,
  };
  const statusWarnings = [];
  let statusTransition;
  try {
    const transition = requireHostApi(runtime)?.statusTags?.transition;
    if (typeof transition !== "function") {
      throw new Error("literature-analysis statusTags API is unavailable");
    }
    statusTransition = await transition({
      item: parentItem,
      remove: ["need-analysis"],
    });
    statusWarnings.push(
      ...collectStatusTransitionDiagnostics(
        statusTransition,
        "literature_analysis_status_transition_failed",
      ),
    );
  } catch (error) {
    statusWarnings.push({
      code: "literature_analysis_status_transition_failed",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  return appendSkillDiagnosticsToResult(
    {
      ...appliedWithRepresentativeImage,
      partial: statusWarnings.length > 0,
      status_transition: statusTransition,
      status_warnings: statusWarnings,
      sidecar_apply: sidecarApply,
      literature_matching_metadata: literatureMatchingMetadataResolved.payload
        ? {
            status: "attached",
            entry: literatureMatchingMetadataResolved.entryPath,
          }
        : {
            status: "unavailable",
            warning: literatureMatchingMetadataResolved.warning,
          },
    },
    skillOutputDiagnostics,
  );
}

function resolveSequenceSteps(runResult) {
  const steps = runResult?.sequence?.steps;
  return Array.isArray(steps) ? steps : [];
}

function findSequenceStep(runResult, stepId) {
  const normalized = String(stepId || "").trim();
  return resolveSequenceSteps(runResult).find(
    (entry) => String(entry?.step_id || "").trim() === normalized,
  );
}

function requireSequenceStepContext(runResult, stepId) {
  const step = findSequenceStep(runResult, stepId);
  if (!step) {
    throw new Error(
      `literature-analysis sequence apply missing step: ${stepId}`,
    );
  }
  if (
    !step.bundleReader ||
    typeof step.bundleReader.readText !== "function" ||
    !step.resultContext
  ) {
    throw new Error(
      `literature-analysis sequence apply missing result context for step: ${stepId}`,
    );
  }
  return step;
}

function summarizeSequence(runResult) {
  const sequence = runResult?.sequence || {};
  return {
    workflow_run_id: String(sequence.workflow_run_id || "").trim() || undefined,
    final_step_id: String(sequence.final_step_id || "").trim() || undefined,
    steps: resolveSequenceSteps(runResult).map((entry) => ({
      step_id: String(entry?.step_id || "").trim(),
      request_id: String(entry?.request_id || "").trim(),
    })),
  };
}

async function applySequenceResultImpl(args) {
  return {
    skipped: true,
    reason: "sequence steps own applyResult",
    sequence: summarizeSequence(args.runResult),
  };
}

export async function applyResult(args) {
  return withPackageRuntimeScope(args?.runtime, () => {
    if (args?.sequenceStep?.phase === "sequence-step") {
      return applyResultImpl(args);
    }
    if (resolveSequenceSteps(args?.runResult).length > 0) {
      return applySequenceResultImpl(args);
    }
    return applyResultImpl(args);
  });
}
