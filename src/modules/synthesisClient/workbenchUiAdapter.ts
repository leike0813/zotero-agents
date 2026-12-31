import {
  SynthesisClientError,
  rebuildSynthesisWorkbenchReadState,
  toSynthesisJsonObject,
  type SynthesisClientErrorCode,
  type SynthesisGraphCommandResult,
  type SynthesisWorkbenchPaperDigestReadRequest,
  type SynthesisWorkbenchProjection,
  type SynthesisWorkbenchReadState,
  type SynthesisWorkbenchSurfaceProjection,
} from "../../../packages/synthesis-contracts/src/index";
import type {
  SynthesisUiCacheReadiness,
  SynthesisUiSnapshotInput,
  SynthesisUiState,
} from "../synthesis/uiModel";
import type { resolveZoteroSynthesisTopicDigestRef } from "../synthesis/libraryAdapter";

export type SynthesisWorkbenchGraphLayoutFailure = {
  graphHash: string;
  layoutAlgorithm: string;
  code: string;
  mutationStatus?: string;
  message: string;
  occurredAt: string;
};

const SYNTHESIS_WORKBENCH_GRAPH_FAILURE_MESSAGE_MAX = 240;

const graphMutationErrorCodes = {
  basis_mismatch: "conflict",
  graph_application_busy: "storage_busy",
  worker_busy: "storage_busy",
  worker_failed: "internal",
  invalid_request: "invalid_request",
  repair_required: "unavailable",
  stopping: "unavailable",
} as const satisfies Record<string, SynthesisClientErrorCode>;

function graphMutationFailureMessage(status: string) {
  return `Citation Graph command failed (${status.replace(/_/g, " ")}).`;
}

function boundedGraphFailureText(value: unknown, max: number) {
  const cleaned = Array.from(typeof value === "string" ? value : "")
    .map((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x1f || code === 0x7f ? " " : character;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(cleaned).slice(0, max).join("");
}

export function createSynthesisWorkbenchGraphLayoutFailure(args: {
  graphHash: string;
  layoutAlgorithm: string;
  error: unknown;
  occurredAt?: string;
}): SynthesisWorkbenchGraphLayoutFailure {
  const errorRow =
    args.error && typeof args.error === "object"
      ? (args.error as {
          code?: unknown;
          details?: Record<string, unknown>;
          message?: unknown;
        })
      : undefined;
  const code = boundedGraphFailureText(errorRow?.code, 64) || "internal";
  const mutationStatus = boundedGraphFailureText(errorRow?.details?.status, 64);
  const message =
    boundedGraphFailureText(
      errorRow?.message ?? args.error,
      SYNTHESIS_WORKBENCH_GRAPH_FAILURE_MESSAGE_MAX,
    ) || graphMutationFailureMessage(mutationStatus || code);
  const occurredAt = boundedGraphFailureText(args.occurredAt, 64);
  return {
    graphHash: args.graphHash.trim(),
    layoutAlgorithm: args.layoutAlgorithm.trim(),
    code,
    ...(mutationStatus ? { mutationStatus } : {}),
    message,
    occurredAt: occurredAt || new Date().toISOString(),
  };
}

export function isSynthesisWorkbenchGraphApplicationBusyError(error: unknown) {
  const record =
    error && typeof error === "object"
      ? (error as {
          code?: unknown;
          status?: unknown;
          message?: unknown;
          details?: Record<string, unknown>;
        })
      : undefined;
  return [
    record?.details?.sidecarCode,
    record?.details?.code,
    record?.details?.status,
    record?.code,
    record?.status,
    record?.message,
  ].some((value) => String(value || "").includes("graph_application_busy"));
}

export function selectSynthesisWorkbenchGraphLayoutFailure(args: {
  graphHash?: unknown;
  layoutAlgorithm?: unknown;
  failure?: SynthesisWorkbenchGraphLayoutFailure;
}) {
  const graphHash =
    typeof args.graphHash === "string" ? args.graphHash.trim() : "";
  const layoutAlgorithm =
    typeof args.layoutAlgorithm === "string" ? args.layoutAlgorithm.trim() : "";
  if (
    graphHash &&
    layoutAlgorithm &&
    args.failure?.graphHash === graphHash &&
    args.failure.layoutAlgorithm === layoutAlgorithm
  ) {
    return args.failure;
  }
  return undefined;
}

export function classifySynthesisWorkbenchGraphMutationResult<
  T extends SynthesisGraphCommandResult,
>(result: T): T {
  const status = typeof result.status === "string" ? result.status.trim() : "";
  if (status === "promoted" || status === "unchanged") {
    return result;
  }
  if (status) {
    const code =
      graphMutationErrorCodes[status as keyof typeof graphMutationErrorCodes];
    if (code) {
      throw new SynthesisClientError(
        code,
        graphMutationFailureMessage(status),
        { status },
      );
    }
    throw new SynthesisClientError(
      "internal",
      graphMutationFailureMessage(status),
      { status },
    );
  }
  throw new SynthesisClientError(
    "internal",
    "Citation Graph command result is missing its contract status.",
    {},
  );
}

export function resolveSynthesisWorkbenchGraphLayoutStatus(args: {
  graphHash?: unknown;
  layoutAlgorithm?: unknown;
  layoutStatus?: unknown;
  failure?: SynthesisWorkbenchGraphLayoutFailure;
}): SynthesisUiCacheReadiness {
  const layoutStatus: SynthesisUiCacheReadiness =
    args.layoutStatus === "ready" ||
    args.layoutStatus === "refreshing" ||
    args.layoutStatus === "stale" ||
    args.layoutStatus === "failed"
      ? args.layoutStatus
      : "missing";
  if (layoutStatus === "ready") {
    return "ready";
  }
  if (selectSynthesisWorkbenchGraphLayoutFailure(args)) {
    return "failed";
  }
  return layoutStatus;
}

export function toSynthesisWorkbenchReadState(
  state: SynthesisUiState,
  options?: {
    graphWindowCursor?: string;
    expectedGraphHash?: string;
    topics?: SynthesisWorkbenchReadState["topics"];
    indexCursor?: string;
    indexLimit?: number;
    indexExpectedBasis?: string;
    indexSourceRefs?: string[];
    indexProjection?: "summary" | "references" | "matches";
  },
): SynthesisWorkbenchReadState {
  return rebuildSynthesisWorkbenchReadState({
    ...(options?.topics ? { topics: options.topics } : {}),
    registry: {
      scope: state.registry.scope === "referenced" ? "referenced" : "library",
      search: state.registry.search.trim().toLowerCase(),
      artifactCoverage:
        state.registry.scope === "referenced"
          ? "all"
          : state.registry.artifactCoverage,
      bindingStatus:
        state.registry.scope === "referenced"
          ? state.registry.bindingStatus
          : "all",
      ...(options?.indexProjection
        ? { projection: options.indexProjection }
        : {}),
      expandedSourceRefs:
        options?.indexCursor !== undefined || options?.indexLimit !== undefined
          ? []
          : state.registry.expandedSourceRefs,
      ...(options?.indexCursor !== undefined
        ? { cursor: options.indexCursor }
        : {}),
      ...(options?.indexLimit !== undefined
        ? { limit: options.indexLimit }
        : {}),
      ...(options?.indexExpectedBasis
        ? { expectedBasis: options.indexExpectedBasis }
        : {}),
      ...(options?.indexSourceRefs
        ? { sourceRefs: options.indexSourceRefs }
        : {}),
    },
    reviews: {
      activeTab: state.reviews.activeTab,
      status: state.reviews.status,
      kind: state.reviews.kind,
      confidence: state.reviews.confidence,
      search: state.reviews.search,
      cursor: "0",
      limit: 25,
    },
    reader: {
      topicId: state.reader.topicId,
    },
    graph: {
      filters: {
        ...(state.graph.topicId === "all"
          ? {}
          : { topicId: state.graph.topicId }),
        nodeKinds: state.graph.nodeKinds,
        ...(state.graph.role === "all" ? {} : { roles: [state.graph.role] }),
        includeLowSignal: state.graph.showLowSignalReferences,
        search: state.graph.search,
      },
      layoutAlgorithm: state.graph.layoutAlgorithm,
      ...(options?.graphWindowCursor
        ? { windowCursor: options.graphWindowCursor }
        : {}),
      ...(options?.expectedGraphHash
        ? { basis: { expectedGraphHash: options.expectedGraphHash } }
        : {}),
    },
  });
}

export function toSynthesisUiSnapshotInput(
  projection:
    | SynthesisWorkbenchProjection
    | SynthesisWorkbenchSurfaceProjection,
): SynthesisUiSnapshotInput {
  const input = projection as unknown as SynthesisUiSnapshotInput;
  const registry = input.registry;
  if (!registry?.rows?.length) return input;
  const rows = registry.rows.map((row) => {
    if (!("library_id" in row && "item_key" in row)) return row;
    const { library_id, item_key, ...fields } = row;
    return {
      ...fields,
      libraryId: typeof library_id === "number" ? library_id : undefined,
      itemKey: typeof item_key === "string" ? item_key : undefined,
    };
  });
  return { ...input, registry: { ...registry, rows } };
}

export async function toSynthesisWorkbenchPaperDigestReadRequest(
  args: Record<string, unknown>,
  resolveDigestRef?: typeof resolveZoteroSynthesisTopicDigestRef,
): Promise<SynthesisWorkbenchPaperDigestReadRequest> {
  const topicId = typeof args.topicId === "string" ? args.topicId.trim() : "";
  const paperRefValue = args.paper_ref ?? args.paperRef;
  const paperRef =
    typeof paperRefValue === "string" ? paperRefValue.trim() : "";
  const digestRefValue = args.digest_ref ?? args.digestRef;
  const includeRepresentativeImageValue =
    args.include_representative_image ?? args.includeRepresentativeImage;

  if (!paperRef || typeof includeRepresentativeImageValue !== "boolean") {
    throw new SynthesisClientError(
      "invalid_request",
      "Synthesis Workbench paper digest request is incomplete",
      {
        field: !paperRef ? "paperRef" : "includeRepresentativeImage",
      },
    );
  }

  let digestRef: SynthesisWorkbenchPaperDigestReadRequest["digestRef"];
  if (digestRefValue !== undefined) {
    let localRef = digestRefValue;
    if (digestRefValue && typeof digestRefValue === "object") {
      const prototype = Object.getPrototypeOf(digestRefValue);
      if (
        prototype &&
        prototype !== Object.prototype &&
        Object.getPrototypeOf(prototype) === null
      ) {
        const constructor = Object.getOwnPropertyDescriptor(
          prototype,
          "constructor",
        )?.value;
        if (
          typeof constructor === "function" &&
          constructor.prototype === prototype &&
          Function.prototype.toString.call(constructor) ===
            Function.prototype.toString.call(Object)
        ) {
          // The direct Workbench bridge passes the page's plain object by reference.
          localRef = { ...digestRefValue };
        }
      }
    }
    const source = toSynthesisJsonObject(localRef, "$.workbench.digestRef");
    const digestPaperRef = source.paper_ref ?? source.paperRef;
    const payloadHash = source.payload_hash ?? source.payloadHash;
    const locator = source.locator;
    const libraryId = source.library_id ?? source.libraryId;
    const noteKey = source.note_key ?? source.noteKey;
    if (
      typeof digestPaperRef !== "string" ||
      digestPaperRef.trim() !== paperRef ||
      (payloadHash !== undefined &&
        (typeof payloadHash !== "string" || !payloadHash.trim())) ||
      (locator !== undefined &&
        (typeof locator !== "string" || !locator.trim())) ||
      (libraryId !== undefined &&
        (typeof libraryId !== "number" ||
          !Number.isSafeInteger(libraryId) ||
          libraryId <= 0)) ||
      (noteKey !== undefined &&
        (typeof noteKey !== "string" || !noteKey.trim()))
    ) {
      throw new SynthesisClientError(
        "invalid_request",
        "Synthesis Workbench digest reference is invalid",
        { field: "digestRef" },
      );
    }
    if (typeof locator === "string" && typeof payloadHash === "string") {
      digestRef = {
        paperRef,
        locator: locator.trim(),
        payloadHash: payloadHash.trim(),
        ...(typeof libraryId === "number" ? { libraryId } : {}),
        ...(typeof noteKey === "string" ? { noteKey: noteKey.trim() } : {}),
      };
    } else if (resolveDigestRef && typeof noteKey === "string") {
      digestRef = await resolveDigestRef(
        paperRef,
        noteKey.trim(),
        typeof libraryId === "number" ? libraryId : undefined,
      );
      if (digestRef && typeof payloadHash === "string") {
        digestRef.payloadHash = payloadHash.trim();
      }
    }
  }

  return {
    ...(topicId ? { topicId } : {}),
    paperRef,
    ...(digestRef ? { digestRef } : {}),
    includeRepresentativeImage: includeRepresentativeImageValue,
  };
}
