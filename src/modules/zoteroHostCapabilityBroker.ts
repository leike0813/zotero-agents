import { resolveRuntimeZotero } from "../utils/runtimeBridge";
import { synthesisProductionOperationDeadlineMs } from "./synthesis/production/synthesisProductionRpcPolicy";
import {
  createZoteroHostAcquisition,
  type ZoteroHostAcquisition,
  type AcquisitionDependencies,
} from "./zoteroHost/zoteroHostAcquisition";
import { createNativeAcquisitionDependencies } from "./zoteroHost/zoteroHostAcquisitionNative";
import {
  createNativeSynthesisLibraryLexicalPort,
  createNativeSynthesisLibraryRetrievalPort,
  type NativeSynthesisLibraryLexicalPort,
  type NativeSynthesisLibraryLexicalResult,
} from "./synthesisClient/nativeComposition";
import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";
import {
  buildWorkbenchPayloadEnvelope,
  buildWorkbenchPayloadPngBytes,
  canonicalLogicalNotePayloadHash,
  decodeBase64Utf8,
  encodeBase64Utf8,
  ZoteroNotePayloadResourceLimitError,
  type ZoteroNotePayloadBlock,
  type ZoteroNotePayloadDetail,
} from "./zoteroHost/notePayloadCodec";
import {
  collectPayloadAnchors,
  listNotePayloadBlocksForItemPage,
  ZoteroNotePayloadAttachmentMissingError,
  ZoteroNotePayloadCursorError,
  ZoteroNotePayloadPageLimitError,
} from "./zoteroHost/zoteroNotePayloadResolver";
import {
  resolveLibraryArtifactReadiness,
  type LibraryArtifactItem,
  type LibraryArtifactReadiness,
  type LibraryArtifactReadOptions,
} from "./zoteroHost/libraryArtifactReadiness";
import {
  queryZoteroLibraryPage,
  queryZoteroAnnotationPage,
  queryZoteroChildItemPage,
  queryZoteroCollectionPage,
  queryZoteroSavedSearchPage,
  ZoteroLibraryCriteriaError,
  ZoteroLibraryCursorError,
  ZoteroLibraryPageLimitError,
  ZoteroLibrarySourceQueryError,
} from "./zoteroHost/zoteroLibraryPageQuery";
import { createSha256Accumulator, sha256Hex } from "../utils/sha256";
import { yieldToEventLoop } from "../utils/runtimeCompatibility";
import type {
  AnnotationDetailDto,
  AnnotationItemSummaryDto,
  AttachmentDetailDto,
  AttachmentItemSummaryDto,
  CollectionDto,
  CreatorDto,
  CurrentViewDto,
  CurrentViewSourceDto,
  ItemDetailDto,
  ItemSummaryDto,
  JsonObject,
  JsonValue,
  LibraryListCollectionsPageDto,
  LibraryListCollectionsRequestDto,
  LibraryListItemAttachmentsPageDto,
  LibraryListItemNotesPageDto,
  LibraryListAnnotationsPageDto,
  LibraryListNotePayloadsPageDto,
  LibraryListSavedSearchesPageDto,
  LibraryListSavedSearchesRequestDto,
  LibraryPageRequestDto,
  LibraryListItemsPageDto,
  LibraryListItemsRequestDto,
  LibraryTraversalBatchDto,
  LibraryTraversalCompletionEvidenceDto,
  LibraryTraversalRequestDto,
  LibraryTraversalResultDto,
  LiteratureIngestEnrichmentOutcomeDto,
  LiteratureIngestPaperDto,
  LiteratureIngestRequestDto,
  LiteratureIngestResultDto,
  LogicalNotePayloadDto,
  MetadataLookupRequestDto,
  MetadataLookupResultDto,
  MetadataTranslationEvidenceDto,
  NavigationSelectionInputDto,
  NavigationResult,
  NavigationLibraryViewRef,
  ReaderLocation,
  NoteDetailDto,
  NoteDetailResultDto,
  NoteDetailOptionsDto,
  NoteItemSummaryDto,
  NotePayloadOptionsDto,
  NotePayloadSummaryDto,
  NotePayloadValueDto,
  NoteSummaryDto,
  PortableCollectionRef as ZoteroHostCollectionRefInput,
  PortableItemRef as ZoteroHostItemRefInput,
  PortableSavedSearchRef,
  RegularItemDetailDto,
  RegularItemSummaryDto,
  LibraryItemSearchRequestDto,
  LibraryItemSearchResultDto,
  SelectedItemSummaryDto,
  SelectedItemsPageDto,
  SelectedItemsPageRequestDto,
  PortableRegularItemDto,
  ItemUpdateMetadataRequest,
  MutationChangeDto,
  MutationEntityRef,
  MutationExecuteRequest,
  MutationExecutionResult,
  MutationEntityObservationDto,
  MutationItemResultDto,
  MutationOperation,
  MutationOperationObservation,
  MutationPlanByOperation,
  MutationPreviewOperation,
  MutationPreviewRequestByOperation,
  MutationPreviewResult,
  MutationRequestByOperation,
  MutationResultByOperation,
  AttachmentCreateRequestDto,
  AttachmentMoveRequestDto,
  AttachmentRemoveRequestDto,
  AttachmentReplaceFileRequestDto,
  AttachmentUpdateMetadataRequestDto,
  NoteCreateRequestDto,
  NoteContentInput,
  NotePayloadUpsertRequestDto,
  NoteRemoveRequestDto,
  NoteUpdateContentRequestDto,
  ManagedNoteWriteRequestDto,
  ManagedNoteWriteResultDto,
  ManagedNoteDetailDto,
  ManagedNoteKind,
  LiteratureDigestUpsertRequestDto,
  LiteratureReferencesUpsertRequestDto,
  LiteratureCitationAnalysisUpsertRequestDto,
  LiteratureScoreUpsertRequestDto,
  LiteratureArtifactApplyAnalysisResultDto,
  LiteratureArtifactUpsertResultDto,
  PreparedNoteImageRef,
  StatusTagTransitionRequestDto,
  StatusTagTransitionResultDto,
  TrashSetItemsStateRequest,
  TrashSetItemsStateResultDto,
  WorkflowCallControl,
  WorkflowHostMutationReceiptOperation,
  WorkflowBibliographyOwner,
  WorkflowHostCreatorDto as ZoteroHostMetadataCreatorDto,
} from "../workflows/types";
import {
  attachReferencesBasis,
  compactCitationAnalysisSnippets,
  generateSourceReferenceId,
  SOURCE_REFERENCE_ARTIFACT_SCHEMA,
  CITATION_ANALYSIS_ARTIFACT_SCHEMA,
  validateCitationAgainstReferences,
  validateCitationAnalysisArtifact,
  validateSourceReferenceArtifact,
  type CitationAnalysisArtifact,
  type SourceReferenceArtifact,
} from "../../packages/synthesis-contracts/src/sourceReferenceArtifact";
import { renderCitationAnalysisMarkdown } from "../../packages/synthesis-application/src/referenceProjection";
import {
  LITERATURE_SCORE_SCHEMA,
  LITERATURE_SCORE_V2_SCHEMA,
  validateLiteratureScoreArtifact,
  type LiteratureScoreArtifact,
} from "../../packages/synthesis-contracts/src/literatureArtifacts";
import {
  registerZoteroManagedNoteLocalControl,
  inspectManagedNote,
  classifyManagedNoteContent,
  managedNoteKindHint,
  managedNoteReadIssue,
  managedNoteTransferProvenance,
  managedArtifactContent,
  assertManagedWriteWithinLimit,
  managedArtifactTitle,
  managedMarkdownPayload,
  MANAGED_NOTE_PAYLOAD_TYPES,
  MANAGED_NOTE_RESULT_LIMIT,
  readManagedNoteDetail,
  finalizeManagedNoteDetail,
  transferPayloadValueFromBlock,
  deriveCitationHealth,
  readLegacyManagedNoteForMigration,
  MIGRATION_NOTE_PAYLOAD_MAX_BYTES,
  managedNotePayloadSemanticHash,
  type LegacyMigrationCleanupPlan,
  ManagedNoteOwnerError,
  type ManagedNoteTransferIssue,
  type ManagedNoteTransferRecovery,
  type ManagedParentSetSemanticInput,
} from "./zoteroHost/zoteroManagedNotes";
import {
  getBuiltinStatusPolicy,
  getBuiltinStatusTag,
  isBuiltinStatusKey,
  isBuiltinStatusTag,
} from "./synthesis/builtinTagPolicy";
import {
  assertWorkflowHostStrictJsonValue,
  isWorkflowExportFatalError,
  createWorkflowHostErrorData,
  type WorkflowHostErrorCode,
  type WorkflowHostErrorDetailsByCode,
} from "../workflows/workflowHostErrorContract";
import {
  MUTATION_EXECUTE_INPUT_SCHEMA,
  MUTATION_PREVIEW_INPUT_SCHEMA,
} from "../schemas/zoteroHostMutationSchemas";
import {
  hashSynthesisContractCanonicalJson,
  canonicalizeSynthesisContractJson,
  rebuildSynthesisEvidenceSearchRequest,
  SynthesisClientError,
  SYNTHESIS_ANALYSIS_SOURCE_MAX_UTF16,
  SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16,
  SYNTHESIS_MARKDOWN_READ_PAGE_UTF16,
  SYNTHESIS_MARKDOWN_SOURCE_MAX_UTF16,
  sha256SynthesisContractBytes,
  ZOTERO_LIBRARY_SNAPSHOT_BATCH_SIZE_DEFAULT,
  ZOTERO_LIBRARY_SNAPSHOT_BATCH_SIZE_MAX,
  ZOTERO_LIBRARY_SNAPSHOT_ITEM_LIMIT,
  ZOTERO_LIBRARY_SNAPSHOT_ORDER,
  ZOTERO_LIBRARY_SNAPSHOT_SCHEMA,
  ZOTERO_LIBRARY_SNAPSHOT_SCOPE,
  ZOTERO_LIBRARY_SNAPSHOT_TTL_MS,
  type SynthesisHostEvidenceDescriptor,
  type SynthesisSearchSourceKind,
  type SynthesisHostEvidenceLocation,
  type SynthesisHostEvidenceReadRequest,
  type SynthesisHostEvidenceReadResult,
  type SynthesisHostEvidenceScope,
  type SynthesisHostEvidenceSourcesRequest,
  type SynthesisHostEvidenceSourcesResult,
  type ZoteroLibrarySnapshotCallerScope,
  type ZoteroLibrarySnapshotIncompleteResultDto,
  type ZoteroLibrarySnapshotItemDto,
  type ZoteroLibrarySnapshotPageDto,
  type ZoteroLibrarySnapshotRequestDto,
} from "../../packages/synthesis-contracts/src/index";
import {
  configureMutationAuthorityRuntimeForTests,
  executeReservedMutation,
  getMutationOperation,
  lookupReservedMutation,
  MutationAuthorityAdmissionError,
  MutationAuthorityExecutionError,
  resetMutationAuthorityRuntimeForTests,
  type ZoteroHostMutationCallerScope,
} from "./zoteroHostMutationAuthority";
import { createWorkflowPreparedImageScope } from "../workflows/workflowNoteImagePreparation";
import {
  createRuntimeBoundZoteroHostPreparedFiles,
  type PreparedStoredAttachment,
  type ResolvedPreparedStoredAttachment,
  type ZoteroHostPreparedFiles,
} from "./zoteroHost/zoteroHostPreparedFiles";
export type { PreparedStoredAttachment } from "./zoteroHost/zoteroHostPreparedFiles";
import {
  copyRuntimeFile,
  ensureRuntimeDirectory,
  getRuntimePersistencePaths,
  readRuntimeBytes,
  removeRuntimePath,
  statRuntimePathStrict,
  runtimePathExists,
  writeRuntimeBytes,
} from "./runtimePersistence";
import { joinPath } from "../utils/path";
import {
  nativeMutations,
  type StoredAttachmentMetadata,
} from "./zoteroHost/zoteroHostNativeMutations";
import { brokerMutationPrimitives } from "./zoteroHost/zoteroHostBrokerPrimitives";
import {
  executeHostTrashMutation,
  prepareHostTrashMutation,
  type PreparedHostTrashMutation,
} from "./zoteroHost/zoteroHostTrash";
import { createWorkflowBibliographyOwner } from "../workflows/bibliography";

type ZoteroHostNoteMutationCallerScope = ZoteroHostMutationCallerScope &
  Readonly<{
    preparedImages?: Readonly<{
      resolve(ref: PreparedNoteImageRef): { blob: Blob };
    }>;
  }>;

export type {
  JsonObject,
  JsonPrimitive,
  JsonValue,
  PortableCollectionRef as ZoteroHostCollectionRefInput,
  PortableItemRef as ZoteroHostItemRefInput,
  WorkflowHostCreatorDto as ZoteroHostMetadataCreatorDto,
  WorkflowBibliographyOwner,
} from "../workflows/types";

export type ZoteroHostItemSummaryDto = {
  id: number;
  key: string;
  libraryId: number;
  itemType: string;
  title: string;
  creators: string[];
  year: string;
  date: string;
  publicationTitle: string;
  tags: string[];
  collections: Array<number | string>;
  parent?: {
    id: number;
    key: string;
  };
};

export type ZoteroHostItemDetailDto = ZoteroHostItemSummaryDto & {
  revision: string;
  fields: Record<string, string | number | boolean>;
  noteCount: number;
  attachmentCount: number;
  relatedItemKeys: string[];
};

export type ZoteroHostNoteDto = {
  id: number;
  key: string;
  libraryId: number;
  title: string;
  html?: string;
  text?: string;
  textExcerpt?: string;
  textLength?: number;
  htmlLength?: number;
  warnings?: string[];
  errors?: ZoteroHostCapabilityIssue[];
  parent?: {
    id: number;
    key: string;
    title: string;
  };
};

export type ZoteroHostAttachmentDto = {
  id: number;
  key: string;
  libraryId: number;
  title: string;
  contentType: string;
  path: string;
  filename: string;
  warnings?: string[];
  errors?: ZoteroHostCapabilityIssue[];
  parent?: {
    id: number;
    key: string;
    title: string;
  };
};

export type ZoteroHostCollectionDto = {
  id: number | string;
  key: string;
  name: string;
  libraryId: number;
  parentId?: number | string;
  parentKey?: string;
  path?: string[];
};

export type ZoteroHostReaderLocation = ReaderLocation;

export type ZoteroHostLibraryListArgs = {
  libraryId?: number | string;
  collection?: ZoteroHostCollectionRefInput;
  collectionId?: number | string;
  collectionKey?: string;
  collectionLibraryId?: number | string;
  tag?: string;
  itemType?: string;
  filter?: string;
  limit?: number | string;
  cursor?: string;
};

export type ZoteroHostLibraryReadinessCheck = "pdf" | "markdown" | "analysis";

export type ZoteroHostLibraryReadinessAuditArgs = ZoteroHostLibraryListArgs & {
  checks?: ZoteroHostLibraryReadinessCheck[] | string;
  missingOnly?: boolean | string | number;
  missing_only?: boolean | string | number;
};

export type ZoteroHostLibraryItemSummaryDto = ZoteroHostItemSummaryDto & {
  noteCount: number;
  attachmentCount: number;
};

export type ZoteroHostLibraryListResponse = {
  items: ZoteroHostLibraryItemSummaryDto[];
  nextCursor: string;
  totalScanned: number;
  returned: number;
  hasMore: boolean;
  filters: {
    libraryId?: number;
    collection?: ZoteroHostCollectionDto;
    tag?: string;
    itemType?: string;
    filter?: string;
  };
};

export type ZoteroHostLibrarySyncSnapshotItemDto = ZoteroLibrarySnapshotItemDto;
export type ZoteroHostLibrarySyncSnapshotResponse =
  ZoteroLibrarySnapshotPageDto;
export type ZoteroHostLibrarySyncSnapshotRequest =
  ZoteroLibrarySnapshotRequestDto;
export type ZoteroHostLibrarySnapshotCallerScope =
  ZoteroLibrarySnapshotCallerScope;

export type ZoteroHostLibraryReadinessItemDto =
  ZoteroHostLibraryItemSummaryDto & {
    readiness: {
      pdf: "present" | "missing";
      markdown: "present" | "missing";
      analysis: "present" | "missing";
    };
    missing: ZoteroHostLibraryReadinessCheck[];
    evidence: {
      artifacts: string[];
      artifactState: string;
      pdf: {
        present: boolean;
        filename?: string;
      };
      markdown: {
        present: boolean;
        matchingStem?: string;
        markdownStemCount: number;
      };
      analysis: {
        present: boolean;
        missingParts: Array<"digest" | "references" | "citation-analysis">;
      };
    };
  };

export type ZoteroHostLibraryReadinessAuditResponse = {
  schema: "zotero.library.readiness_audit.v1";
  generatedAt: string;
  checks: ZoteroHostLibraryReadinessCheck[];
  missingOnly: boolean;
  items: ZoteroHostLibraryReadinessItemDto[];
  nextCursor: string;
  hasMore: boolean;
  returned: number;
  totalScanned: number;
  filters: ZoteroHostLibraryListResponse["filters"];
};

export type ZoteroHostNotePayloadSummaryDto = Omit<
  ZoteroNotePayloadBlock,
  "encodedValue" | "decodedText" | "payload" | "markdown"
>;

export type ZoteroHostNotePayloadDetailDto = Omit<
  ZoteroNotePayloadDetail,
  "encodedValue" | "decodedText" | "payload"
> & {
  payload: JsonValue | null;
  maxChars: number;
};

export type ZoteroHostAnnotationDto = {
  id?: number;
  key?: string;
  libraryId?: number;
  parentItemId?: number;
  parentItemKey?: string;
  type: string;
  text: string;
  comment: string;
  color: string;
  pageLabel: string;
  sortIndex: string;
};

export type ZoteroHostCapabilityIssue = {
  code: string;
  message: string;
  details?: JsonValue;
};

export type ZoteroHostCapabilityErrorCode = WorkflowHostErrorCode;

export class ZoteroHostCapabilityError extends Error {
  readonly schema: "zotero-agents.workflow-host-error.v1";
  readonly retryable: boolean;
  readonly details: WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode];

  constructor(
    readonly code: ZoteroHostCapabilityErrorCode,
    message: string,
    details: WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
    retryable = false,
  ) {
    super(message);
    const data = createWorkflowHostErrorData(code, details as never, {
      retryable,
    });
    this.name = "ZoteroHostCapabilityError";
    this.schema = data.schema;
    this.retryable = data.retryable;
    this.details = data.details;
  }
}

type ManagedArtifactDiagnosticCode =
  | "invalid_artifact"
  | "legacy_artifact_requires_migration";

/**
 * Managed-artifact diagnostics are semantic reader outcomes. They are kept
 * separate from the eleven-code Workflow Host transport taxonomy so callers
 * can classify a legacy/corrupt note without exposing a native exception or
 * pretending that it is an ordinary read failure.
 */
class ZoteroManagedArtifactDiagnostic extends Error {
  readonly retryable: boolean;

  constructor(
    readonly code: ManagedArtifactDiagnosticCode,
    message: string,
    readonly details: JsonObject = {},
    retryable = false,
  ) {
    super(message);
    this.name = "ZoteroManagedArtifactDiagnostic";
    this.retryable = retryable;
  }
}

export type ZoteroHostAnnotationExportDto = {
  format: string;
  annotations: ZoteroHostAnnotationDto[];
  markdown?: string;
};

export type ZoteroHostItemAuditStateDto = {
  target: { libraryId: number; itemKey: string };
  revision: string;
  tagDigest: string;
  tags: string[];
};

export type ZoteroHostArtifactReadinessItemDto = Pick<
  LibraryArtifactReadiness,
  "state" | "artifacts" | "literatureScore"
> & {
  ref: ZoteroHostItemRefInput;
};

/**
 * Trusted in-process control for the seven navigation capabilities.
 *
 * `onEffectStarted` is notified synchronously immediately before the Broker's
 * first UI effect (including a Reader tab reservation or loaded-Reader
 * selection) and only after the captured window and caller signal are
 * revalidated. Callers use it to distinguish a confirmed no-effect failure
 * from an unknown one, because a late cancellation must not roll back, replay
 * or negate an effect that already started. It never enters portable DTOs,
 * durable evidence or model-visible schemas.
 */
export type ZoteroNavigationCallControl = WorkflowCallControl & {
  onEffectStarted?: () => void;
};

export type ZoteroHostArtifactReadinessOptions = Readonly<{
  /** Consume generated artifacts only; skip the parent attachment scan. */
  generatedOnly?: boolean;
}>;

export interface ZoteroHostCapabilityBroker {
  readonly acquisition: ZoteroHostAcquisition;
  readonly context: {
    getCurrentView(): CurrentViewDto;
    getSelectedItems(
      request?: SelectedItemsPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<SelectedItemsPageDto>;
  };
  readonly navigation: {
    focusZotero(
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    selectLibraryView(
      view: NavigationLibraryViewRef,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    selectCollection(
      ref: ZoteroHostCollectionRefInput,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    selectSavedSearch(
      ref: PortableSavedSearchRef,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    revealItems(
      input: NavigationSelectionInputDto,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    openItem(
      ref: ZoteroHostItemRefInput,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
    openReaderLocation(
      input: ReaderLocation,
      control?: ZoteroNavigationCallControl,
    ): Promise<NavigationResult>;
  };
  readonly library: {
    searchItems(
      input: LibraryItemSearchRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryItemSearchResultDto>;
    listItems(
      input: LibraryListItemsRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemsPageDto>;
    traverseItems(
      input: LibraryTraversalRequestDto,
      control: WorkflowCallControl,
      onBatch: (batch: LibraryTraversalBatchDto) => Promise<void> | void,
    ): Promise<LibraryTraversalResultDto>;
    listCollections(
      input: LibraryListCollectionsRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListCollectionsPageDto>;
    listSavedSearches(
      input: LibraryListSavedSearchesRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListSavedSearchesPageDto>;
    syncSnapshot(
      args: ZoteroHostLibrarySyncSnapshotRequest,
      scope?: ZoteroHostLibrarySnapshotCallerScope,
      control?: WorkflowCallControl,
    ): Promise<ZoteroHostLibrarySyncSnapshotResponse>;
    cancelSnapshot(
      snapshotId: string,
      scope?: ZoteroHostLibrarySnapshotCallerScope,
    ): ZoteroLibrarySnapshotIncompleteResultDto;
    readinessAudit(
      args: ZoteroHostLibraryReadinessAuditArgs,
      control?: WorkflowCallControl,
    ): Promise<ZoteroHostLibraryReadinessAuditResponse>;
    getArtifactReadiness(
      refs: ZoteroHostItemRefInput[],
      control?: WorkflowCallControl,
      options?: ZoteroHostArtifactReadinessOptions,
    ): Promise<ZoteroHostArtifactReadinessItemDto[]>;
    getItemDetail(
      ref: ZoteroHostItemRefInput,
      control?: WorkflowCallControl,
    ): Promise<ItemDetailDto>;
    getItemAuditState(
      ref: ZoteroHostItemRefInput,
      control?: WorkflowCallControl,
    ): Promise<ZoteroHostItemAuditStateDto>;
    getItemNotes(
      ref: ZoteroHostItemRefInput,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemNotesPageDto>;
    getNoteDetail(
      ref: ZoteroHostItemRefInput,
      options: NoteDetailOptionsDto,
      control?: WorkflowCallControl,
    ): Promise<NoteDetailResultDto>;
    listNotePayloads(
      ref: ZoteroHostItemRefInput,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListNotePayloadsPageDto>;
    getNotePayload(
      ref: ZoteroHostItemRefInput,
      options: NotePayloadOptionsDto,
      control?: WorkflowCallControl,
    ): Promise<NotePayloadValueDto>;
    listAnnotations(
      ref: ZoteroHostItemRefInput,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListAnnotationsPageDto>;
    exportPortableItems(
      refs: ZoteroHostItemRefInput[],
      control?: WorkflowCallControl,
    ): Promise<PortableRegularItemDto[]>;
    exportAnnotations(
      ref: ZoteroHostItemRefInput,
      args?: { format?: string },
      control?: WorkflowCallControl,
    ): Promise<ZoteroHostAnnotationExportDto>;
    getItemAttachments(
      ref: ZoteroHostItemRefInput,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemAttachmentsPageDto>;
  };
  readonly metadata: {
    translateIdentifier(
      args: MetadataLookupRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MetadataLookupResultDto>;
  };
  readonly bibliography: WorkflowBibliographyOwner;
  readonly mutations: {
    getOperation(
      request: { operationId: string },
      scope: ZoteroHostMutationCallerScope,
    ): Promise<MutationOperationObservation>;
    preview(
      request: MutationPreviewRequestByOperation[MutationPreviewOperation],
      scope: ZoteroHostMutationCallerScope,
    ): Promise<
      MutationPreviewResult<MutationPlanByOperation[MutationPreviewOperation]>
    >;
    execute(
      request: MutationExecuteRequest,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
  };
  readonly statusTags: {
    getPolicy(): ReturnType<typeof getBuiltinStatusPolicy>;
    transition(
      request: StatusTagTransitionRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<StatusTagTransitionResultDto>>;
  };
  readonly notes: {
    create(
      request: NoteCreateRequestDto,
      scope: ZoteroHostNoteMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    updateContent(
      request: NoteUpdateContentRequestDto,
      scope: ZoteroHostNoteMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    remove(
      request: NoteRemoveRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    upsertPayload(
      request: NotePayloadUpsertRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
  };
  readonly managedNotes: {
    writeCustom(
      request: ManagedNoteWriteRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>;
    writeConversation(
      request: ManagedNoteWriteRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>;
  };
  readonly literatureArtifacts: {
    upsertDigest(
      request: LiteratureDigestUpsertRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertReferences(
      request: LiteratureReferencesUpsertRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertCitationAnalysis(
      request: LiteratureCitationAnalysisUpsertRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertScore(
      request: LiteratureScoreUpsertRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
  };
  readonly attachments: {
    create(
      request: AttachmentCreateRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    updateMetadata(
      request: AttachmentUpdateMetadataRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    replaceFile(
      request: AttachmentReplaceFileRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    move(
      request: AttachmentMoveRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
    remove(
      request: AttachmentRemoveRequestDto,
      scope: ZoteroHostMutationCallerScope,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<JsonObject>>;
  };
}

export type ZoteroHostEvidenceSourceControl = Readonly<{
  listSources(
    request: SynthesisHostEvidenceSourcesRequest,
  ): Promise<SynthesisHostEvidenceSourcesResult>;
  readSource(
    request: SynthesisHostEvidenceReadRequest,
  ): Promise<SynthesisHostEvidenceReadResult>;
}>;

const zoteroHostEvidenceSourceControls = new WeakMap<
  ZoteroHostCapabilityBroker,
  ZoteroHostEvidenceSourceControl
>();

export function getZoteroHostEvidenceSourceControl(
  broker: ZoteroHostCapabilityBroker,
): ZoteroHostEvidenceSourceControl {
  const control = zoteroHostEvidenceSourceControls.get(broker);
  if (!control) {
    throw new Error(
      "Zotero Host Broker evidence source control is unavailable",
    );
  }
  return control;
}

type ZoteroHostAttachmentMutationPrimitives = Readonly<{
  createStoredFile?: (
    request: AttachmentCreateRequestDto,
    parent: Zotero.Item | null,
  ) => Promise<Zotero.Item>;
  replaceFile?: (
    request: AttachmentReplaceFileRequestDto,
    attachment: Zotero.Item,
  ) => Promise<Zotero.Item>;
  cleanupPreparedFile?: () => Promise<void>;
}>;

declare const preparedCanonicalMutationBrand: unique symbol;

/**
 * Process-local authority for a previously scanned canonical mutation. It has
 * no serializable representation and is only meaningful to its originating
 * Broker control.
 */
export type PreparedCanonicalMutation<K extends MutationOperation> = Readonly<{
  readonly [preparedCanonicalMutationBrand]: K;
}>;

export type DeferredPreparedStoredAttachment = Readonly<{
  prepare(control?: WorkflowCallControl): Promise<PreparedStoredAttachment>;
}>;

export type BrokerTrustedMutationResources = Readonly<{
  deferredStoredAttachment?: DeferredPreparedStoredAttachment;
  preparedFiles?: ZoteroHostPreparedFiles;
}>;

export type PreparedCanonicalMutationResult<K extends MutationOperation> =
  | Readonly<{
      state: "settled";
      result: MutationExecutionResult<MutationResultByOperation[K]>;
    }>
  | Readonly<{
      state: "prepared";
      preview: MutationPreviewResult<MutationPlanByOperation[K]>;
      prepared: PreparedCanonicalMutation<K>;
    }>;

export type ZoteroHostCanonicalMutationControl = Readonly<{
  prepare<K extends MutationOperation>(args: {
    input: MutationRequestByOperation[K];
    scope: ZoteroHostMutationCallerScope;
    resources?: BrokerTrustedMutationResources;
    control?: WorkflowCallControl;
  }): Promise<PreparedCanonicalMutationResult<K>>;
  execute<K extends MutationOperation>(args: {
    input: MutationRequestByOperation[K];
    scope: ZoteroHostMutationCallerScope;
    prepared: PreparedCanonicalMutation<K>;
    control?: WorkflowCallControl;
    onPreparedFileOwnershipTransferred?: () => void;
  }): Promise<MutationExecutionResult<MutationResultByOperation[K]>>;
  /**
   * Normalize a semantic managed-artifact authoring value against the parent's
   * current canonical artifact. New Source Reference IDs are Broker-generated
   * once per logical call and returned so the caller can persist them and reuse
   * them on approval continuations. No storage operation or parallel writer is
   * exposed; the returned value is the only canonical projection.
   */
  normalizeManagedAuthoring(args: {
    operation: ZoteroHostManagedAuthoringOperation;
    parentRef: ZoteroHostItemRefInput;
    value: JsonValue;
    generatedSourceReferenceIds?: readonly string[];
    control?: WorkflowCallControl;
  }): Promise<ZoteroHostManagedAuthoringResult>;
}>;

export type ZoteroHostManagedAuthoringOperation =
  | "literature_artifact.upsert_references"
  | "literature_artifact.upsert_citation_analysis"
  | "literature_artifact.upsert_score";

export type ZoteroHostManagedAuthoringResult = Readonly<{
  value: JsonValue;
  generatedSourceReferenceIds: string[];
}>;

type PreparedCanonicalMutationRecord = Readonly<{
  operation: MutationOperation;
  scope: string;
  semanticDigest: string;
  observations: MutationEntityObservationDto[];
  observationDigest: string;
  planDigest: string;
  destructivePrepared?: LegacyDestructivePreparedMutation;
  trashPrepared?: PreparedHostTrashMutation;
  ingestPrepared?: CanonicalLiteratureIngestPrepared;
  expiresAt: number;
  deferredStoredAttachment?: DeferredPreparedStoredAttachment;
  preparedStoredAttachment?: PreparedStoredAttachment;
  preparedFileSnapshot?: PreparedStoredAttachment["snapshot"];
  preparedFiles?: ZoteroHostPreparedFiles;
}>;

const canonicalMutationControls = new WeakMap<
  ZoteroHostCapabilityBroker,
  ZoteroHostCanonicalMutationControl
>();

const SUMMARY_TEXT_LIMIT = 300;
const FIELD_TEXT_LIMIT = 4000;
const NOTE_TEXT_LIMIT = 4000;
const NOTE_HTML_INPUT_LIMIT = 50000;
const NOTE_PAYLOAD_TYPE_RE = /^[a-z0-9][a-z0-9._-]*$/;
const NOTE_PAYLOAD_MAX_BYTES = 1024 * 1024;
const PAYLOAD_IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAsTAAALEwEAmpwYAAAJ9GlUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSLvu78iIGlkPSJXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQiPz4gPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iQWRvYmUgWE1QIENvcmUgNS42LWMxNDUgNzkuMTYzNDk5LCAyMDE4LzA4LzEzLTE2OjQwOjIyICAgICAgICAiPiA8cmRmOlJERiB4bWxuczpyZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0iIiB4bWxuczp4bXA9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8iIHhtbG5zOmRjPSJodHRwOi8vcHVybC5vcmcvZGMvZWxlbWVudHMvMS4xLyIgeG1sbnM6cGhvdG9zaG9wPSJodHRwOi8vbnMuYWRvYmUuY29tL3Bob3Rvc2hvcC8xLjAvIiB4bWxuczp4bXBNTT0iaHR0cDovL25zLmFkb2JlLmNvbS94YXAvMS4wL21tLyIgeG1sbnM6c3RFdnQ9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9zVHlwZS9SZXNvdXJjZUV2ZW50IyIgeG1sbnM6c3RSZWY9Imh0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC9zVHlwZS9SZXNvdXJjZVJlZiMiIHhtcDpDcmVhdG9yVG9vbD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiB4bXA6Q3JlYXRlRGF0ZT0iMjAyNi0wNS0yMFQyMjowODo0MCswODowMCIgeG1wOk1vZGlmeURhdGU9IjIwMjYtMDUtMjFUMDA6MDA6MDUrMDg6MDAiIHhtcDpNZXRhZGF0YURhdGU9IjIwMjYtMDUtMjFUMDA6MDA6MDUrMDg6MDAiIGRjOmZvcm1hdD0iaW1hZ2UvcG5nIiBwaG90b3Nob3A6Q29sb3JNb2RlPSIzIiBwaG90b3Nob3A6SUNDUHJvZmlsZT0ic1JHQiBJRUM2MTk2Ni0yLjEiIHhtcE1NOkluc3RhbmNlSUQ9InhtcC5paWQ6ODlhNTNjMGYtMDBiMy1lYTQ5LWI3ZDAtODM5MDg0ZjJhYzc3IiB4bXBNTTpEb2N1bWVudElEPSJhZG9iZTpkb2NpZDpwaG90b3Nob3A6MDgwODY0ZDAtNmJmMi0zMTQ5LTk5YTctODYzMTY3YzRlNWVmIiB4bXBNTTpPcmlnaW5hbERvY3VtZW50SUQ9InhtcC5kaWQ6YzQzYzZkZDgtZGI3Yy0yYzQ4LWI4ZjctZjQyM2VlMmQ5OGUyIj4gPHhtcE1NOkhpc3Rvcnk+IDxyZGY6U2VxPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY3JlYXRlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDpjNDNjNmRkOC1kYjdjLTJjNDgtYjhmNy1mNDIzZWUyZDk4ZTIiIHN0RXZ0OndoZW49IjIwMjYtMDUtMjBUMjI6MDg6NDArMDg6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iY29udmVydGVkIiBzdEV2dDpwYXJhbWV0ZXJzPSJmcm9tIGltYWdlL3BuZyB0byBhcHBsaWNhdGlvbi92bmQuYWRvYmUucGhvdG9zaG9wIi8+IDxyZGY6bGkgc3RFdnQ6YWN0aW9uPSJzYXZlZCIgc3RFdnQ6aW5zdGFuY2VJRD0ieG1wLmlpZDoyNzFiM2YwZi0xMmU5LTFjNDAtODUwYS04MDY4Y2Y1YzM4MmMiIHN0RXZ0OndoZW49IjIwMjYtMDUtMjBUMjM6Mzg6MDcrMDg6MDAiIHN0RXZ0OnNvZnR3YXJlQWdlbnQ9IkFkb2JlIFBob3Rvc2hvcCBDQyAyMDE5IChXaW5kb3dzKSIgc3RFdnQ6Y2hhbmdlZD0iLyIvPiA8cmRmOmxpIHN0RXZ0Omluc3RhbmNlSUQ9InhtcC5paWQ6YzRkNzc5NWYtZmVlMi1iMDQzLTk1NmItYWMyYzg2NWMwOGNiIiBzdEV2dDp3aGVuPSIyMDI2LTA1LTIxVDAwOjAwOjA1KzA4OjAwIiBzdEV2dDpzb2Z0d2FyZUFnZW50PSJBZG9iZSBQaG90b3Nob3AgQ0MgMjAxOSAoV2luZG93cykiIHN0RXZ0OmNoYW5nZWQ9Ii8iLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249ImNvbnZlcnRlZCIgc3RFdnQ6cGFyYW1ldGVycz0iZnJvbSBhcHBsaWNhdGlvbi92bmQuYWRvYmUucGhvdG9zaG9wIHRvIGltYWdlL3BuZyIvPiA8cmRmOmxpIHN0RXZ0OmFjdGlvbj0iZGVyaXZlZCIgc3RFdnQ6cGFyYW1ldGVycz0iY29udmVydGVkIGZyb20gYXBwbGljYXRpb24vdm5kLmFkb2JlLnBob3Rvc2hvcCB0byBpbWFnZS9wbmciLz4gPHJkZjpsaSBzdEV2dDphY3Rpb249InNhdmVkIiBzdEV2dDppbnN0YW5jZUlEPSJ4bXAuaWlkOjg5YTUzYzBmLTAwYjMtZWE0OS1iN2QwLTgzOTA4NGYyYWM3NyIgc3RFdnQ6d2hlbj0iMjAyNi0wNS0yMVQwMDowMDowNSswODowMCIgc3RFdnQ6c29mdHdhcmVBZ2VudD0iQWRvYmUgUGhvdG9zaG9wIENDIDIwMTkgKFdpbmRvd3MpIiBzdEV2dDpjaGFuZ2VkPSIvIi8+IDwvcmRmOlNlcT4gPC94bXBNTTpIaXN0b3J5PiA8eG1wTU06RGVyaXZlZEZyb20gc3RSZWY6aW5zdGFuY2VJRD0ieG1wLmlpZDpjNGQ3Nzk1Zi1mZWUyLWIwNDMtOTU2Yi1hYzJjODY1YzA4Y2IiIHN0UmVmOmRvY3VtZW50SUQ9InhtcC5kaWQ6YzQzYzZkZDgtZGI3Yy0yYzQ4LWI4ZjctZjQyM2VlMmQ5OGUyIiBzdFJlZjpvcmlnaW5hbERvY3VtZW50SUQ9InhtcC5kaWQ6YzQzYzZkZDgtZGI3Yy0yYzQ4LWI4ZjctZjQyM2VlMmQ5OGUyIi8+IDwvcmRmOkRlc2NyaXB0aW9uPiA8L3JkZjpSREY+IDwveDp4bXBtZXRhPiA8P3hwYWNrZXQgZW5kPSJyIj8+EN29wgAACL5JREFUWIWFl39wVNUVxz/3/dxkdxNDEkK0QXTUgYqISou/RRSsdVQoZSw69Ucda7GidhSnHZEidfAX4y+srRXUKopWQK3tdKrTKpXqiKUVW0EJQRETAmTzczfZ9/bde/rH280mSPDuvnnv7d5zz/ed7/ecc58yxjQAOYYPUzxCpTCg+JqRLB7VIKN0JLbtWFtBsiIkDmWnjDGDd0qN6MgDakFqo0DqwrypCbNmdNAjh+d7TGPQy5h8lxld6Kcx6qc+7BE1epL7u+Mu8m5WlkJERkSgjDFVSqleAIST80E4sRBGTWFe14b5qCHImdFBn24o5EkWcuKbvKoygUrrCGyxsbBwXBsnYeElFRWHWdiuoqetEDRNTUxM1jo7DgEg5QBh8eb63V/uWZzLDRxu4SBagdhY2sJJ2CRSNs4YC8ez8RIWTsLCrVA4vsIG1CBNsbP6ybavAzMN2HEIClAiQl82y972TE9TU2OV73uAEBUibNcuLjt0cRn8GAOipRhiVQahwLIsoshs8H1nGoxIQ8pesmQJCnh4xaofd3b31mht8H2XyspKjDYYIxhTOgvGKMQoxACisJRCKWtQP0rFMBSC4zJuzV+lMpdX+5sa2HsQAJ4D4Hke2Wyf/H71OjzPZeEt13LmGVOJomIClNCr8iVI6Vu8jaNSNMBSkHCEp9fZtx81VmVPnWhtOVgInEEovkc6XYkYjWUNzwbPUSilYmciw4EIoAREIWIR6jIIUIytM1TYkiv/NgIAMYYwDFEHTFKAcgwgw6qBKoEpnS1AK9AWIkIpo3e1FqittQ8b4urgALTWBPk8IgaRuDZ4HvTmhFtXC51ZRTIRexbAqaRmJAqt0YYxQKIREUaFcNIp8iwgYhUic4aB49X3Nr163EQOFguGl+UJdNWRz4NqKyiTgCiQMe0J91EgABiNgjCaKIozigKolBIVyEiUSFtt2h1z2mMJzLXoymmcXwKRxMJCDVEpAG57foOjustkZWHtuOt++7WsjoHVMgflKyYyf2EjsPAgKXLrcEEY2Ax2aG78r/PCc2KYiaXjzQ8NPn4H2fp/JExNcU1vtdL7pTnjn06ge1Fc67hANGLTWxCIzwyaJAd9XQMQVKwo0f+aBbTh9krDiR/GCrfs1j78BmX6by8/yOHt8L80fb+OM80+of3tr4qU174bvvvWxvuHmC70t1RXl3lDWgMQ0GKPLBUdiOixbsGzD8lcD1r1hgSdUpYW1t8QzN/5Pc9tzMLbe4bfXWZw93ubL1oC7H1pDJqOZ9k2Xx6+2Tq9J6g/nrxy4/aMvdLoYCcsqP6bEAjSmXOCKxd73Ld75b8DClQpSCrIFXrkVGutgZ6vm2Q2weK7H9TMN4ANQlU7xwD2/xPO9IpMJFlygmD+d+1b9Pbg7F4BSqn+QAqViHRQUgxQYbUimHDp7AmYvi8B4uEazepHD9BNtQNi1XzH+G4oJTYYw9Ml07mfRkmW0tu5h3JFjadn5GWPHHsGypYsYVVPDWceHbN5ZmLN9j775pHF2NCQNDSIS66AYAc+3yPYX+N49AZl2B8/XnDpec9KRmk2fhHywPc972wISbmzgeTYPPfo42Wwfc+dcwhO/fpAr5s0hk8nwyGNP4Lrx1sW1TH9JA+VSHMVZoLCKbRVcV/HmZs2GDUKySeMqoWUPTLwpT5gXCA1o4ak7/UEmT/v2ybyz8V1efPEPKDfJc6vX0NPTw7VXzRucY7TJKjHVQE+5RakYxPBOLOTyQEeBnERgQ7dYoIupkSuAKyhLARYSBMyedTGjkkmat3/KfQtv4IOt25kwcQJnn3seURTiOApjJBARf1gEYknG3sXEEQgC4aSjFY8uS+D4pZ1OeWPm2TabtmuSWhgAjtqsuP+IPFfOmM6RM6azsgtuPG8mY4C71uZY/pqh9xmPqgpRxogaBkBEMEYDZjBHg7zh6EabBXMdGLLbKQ9DU2PIrnZFBXDjaCHMC++39VOXtEh1WEQubNwdUOVofnGxg7ItBkKpiozoYQByuVxlFEXYdjkzlQW5vEHyB/gl7mqVnuYwN8/Tn2guP3cUi46J525qF/IGrqwTeveFuJHws1kVgE9La45/NYfNl03zeiEuRDZAKpn8vHVXM319WUyRgnTaI510qUq5OLYqNqYSFqG/4HBsbR9T6nftm/fA3s717w2gEi5Tx1n840s4YqHFpjaLqSdUAj4vvNXN/BVt//zBOanLa9N2KCIVGGNSIkJzc8vUCy6ctSldPbr/tT/+WaIwLz0de6WrY590798rmY5O6ezslkxnt2QyXdLZ2a3b2/dnmnd8vlake/LGLXsr5y7dNue6h3dLS1u/iGhZubEgIiLbvsjJNffvCOfe+e+rP2rJpGO6DcaYKmWMSQN9xdLotrS0TBg1qsZf3Hdlup0Zd/QucWRckrOS3/GaygcL1E/8yeJ9fPOtNbf8XywuDewmw6ywEGAKOpq0vklV6c3gmwsvVWNYJdVI7yeq137ovHjGuytYOVyA9GxPQMkGmvsz0b0foC9UioCCiCuSCz0g4zk/wHAy6N4uRY+pQAAAABJRU5ErkJggg==";
const PAYLOAD_IMAGE_FALLBACK_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
const LIBRARY_LIST_LIMIT_DEFAULT = 25;
const LIBRARY_LIST_LIMIT_MAX = 100;
const LIBRARY_READINESS_CHECKS: ZoteroHostLibraryReadinessCheck[] = [
  "pdf",
  "markdown",
  "analysis",
];
const TARGET_LIMIT_MAX = 50;
const TAG_LIMIT_MAX = 100;
const TAG_TEXT_LIMIT = 200;
const SELECTED_ITEMS_CURSOR_VERSION = 1;

export function resolveSelectedLibraryTreeRows(
  win: _ZoteroTypes.MainWindow,
): unknown[] {
  const pane = (win as any).ZoteroPane;
  for (const getRows of [
    pane?.getCollectionTreeRows,
    pane?.collectionsView?.getSelectedRows,
  ]) {
    if (typeof getRows !== "function") continue;
    try {
      const rows = getRows.call(
        getRows === pane?.getCollectionTreeRows ? pane : pane?.collectionsView,
      );
      if (Array.isArray(rows)) return rows;
    } catch {
      // Fall through to the legacy single-row shape.
    }
  }
  const itemViewRows = pane?.itemsView?.collectionTreeRows;
  if (Array.isArray(itemViewRows)) return itemViewRows;
  const row = pane?.collectionsView?.selectedTreeRow;
  return row ? [row] : [];
}

export function resolveSelectedLibraryIds(
  win: _ZoteroTypes.MainWindow,
  rows = resolveSelectedLibraryTreeRows(win),
): string[] {
  const pane = (win as any).ZoteroPane;
  let candidates: unknown[] = [];
  if (typeof pane?.getSelectedLibraryIDs === "function") {
    try {
      const selected = pane.getSelectedLibraryIDs();
      if (Array.isArray(selected)) candidates = selected;
    } catch {
      candidates = [];
    }
  }
  if (candidates.length === 0) {
    candidates = rows.map(
      (row: any) => row?.ref?.libraryID ?? row?.ref?.libraryId,
    );
  }
  if (
    candidates.length === 0 &&
    typeof pane?.getSelectedLibraryID === "function"
  ) {
    try {
      candidates = [pane.getSelectedLibraryID()];
    } catch {
      candidates = [];
    }
  }
  const libraryIds: string[] = [];
  for (const candidate of candidates) {
    const value = Number(candidate);
    if (!Number.isFinite(value) || value <= 0) continue;
    const normalized = String(Math.floor(value));
    if (!libraryIds.includes(normalized)) libraryIds.push(normalized);
  }
  return libraryIds;
}

type SelectedItemsCursor = Readonly<{
  version: typeof SELECTED_ITEMS_CURSOR_VERSION;
  basis: string;
  afterIndex: number;
}>;

function encodeSelectedItemsCursor(cursor: SelectedItemsCursor) {
  return encodeBase64Utf8(JSON.stringify(cursor))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function decodeSelectedItemsCursor(value: string): SelectedItemsCursor {
  if (!value || !/^[A-Za-z0-9_-]+$/u.test(value)) {
    throw capabilityError("invalid_request", "selection cursor is malformed", {
      reason: "invalid_value",
      field: "cursor",
    });
  }
  try {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const decoded = JSON.parse(
      decodeBase64Utf8(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
    ) as Record<string, unknown>;
    if (
      decoded.version !== SELECTED_ITEMS_CURSOR_VERSION ||
      typeof decoded.basis !== "string" ||
      !/^[a-f0-9]{64}$/u.test(decoded.basis) ||
      !Number.isSafeInteger(decoded.afterIndex) ||
      Number(decoded.afterIndex) < 0
    ) {
      throw new Error("invalid selection cursor");
    }
    return decoded as unknown as SelectedItemsCursor;
  } catch {
    throw capabilityError("invalid_request", "selection cursor is invalid", {
      reason: "invalid_value",
      field: "cursor",
    });
  }
}

async function selectedItemsBasis(refs: readonly ZoteroHostItemRefInput[]) {
  const digest = await sha256Hex(
    new TextEncoder().encode(
      JSON.stringify({ schema: "zotero.selection.v1", refs }),
    ),
  );
  if (!digest) throw canonicalReadFailure("item");
  return digest;
}

const INGEST_FIELD_LIMIT = 2000;
const NOTE_EXCERPT_DEFAULT = 800;
const NOTE_EXCERPT_MAX = 2000;
const LITERATURE_INGEST_OPERATION = "literature.ingest";
const SNAPSHOT_CAPTURE_PAGE_SIZE = 100;
const SNAPSHOT_ACTIVE_SESSION_LIMIT = 16;

type ZoteroHostSnapshotRuntimeConfiguration = {
  now: () => number;
  randomId: () => string;
  maxItems: number;
};

type ZoteroHostSnapshotCapturedItem = {
  ref: ZoteroHostItemRefInput;
  revision: string;
};

type ZoteroHostSnapshotSession = {
  processId: string;
  snapshotId: string;
  ownerId: string;
  libraryId: number;
  batchSize: number;
  createdAt: number;
  expiresAt: number;
  items: ZoteroHostSnapshotCapturedItem[];
  basisDigest: string;
  deliveredItems: number;
  deliveredBatches: number;
  expectedCursor: string | null;
  expectedOffset: number;
};

function defaultSnapshotRandomId() {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } })
    .crypto;
  if (typeof crypto?.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return [
    Date.now().toString(36),
    Math.random().toString(36).slice(2),
    Math.random().toString(36).slice(2),
  ].join("-");
}

function defaultSnapshotRuntime(): ZoteroHostSnapshotRuntimeConfiguration {
  return {
    now: () => Date.now(),
    randomId: defaultSnapshotRandomId,
    maxItems: ZOTERO_LIBRARY_SNAPSHOT_ITEM_LIMIT,
  };
}

let snapshotRuntime = defaultSnapshotRuntime();
let snapshotProcessId = snapshotRuntime.randomId();
const snapshotSessions = new Map<string, ZoteroHostSnapshotSession>();

export function configureZoteroHostSnapshotRuntimeForTests(
  configuration: Partial<ZoteroHostSnapshotRuntimeConfiguration>,
) {
  const defaults = defaultSnapshotRuntime();
  snapshotRuntime = {
    now: configuration.now || defaults.now,
    randomId: configuration.randomId || defaults.randomId,
    maxItems: Math.min(
      ZOTERO_LIBRARY_SNAPSHOT_ITEM_LIMIT,
      Math.max(1, Math.floor(configuration.maxItems || defaults.maxItems)),
    ),
  };
  snapshotSessions.clear();
  snapshotProcessId = snapshotRuntime.randomId();
}

export function resetZoteroHostSnapshotRuntimeForTests() {
  snapshotRuntime = defaultSnapshotRuntime();
  snapshotSessions.clear();
  snapshotProcessId = snapshotRuntime.randomId();
}

const DETAIL_FIELDS = [
  "title",
  "abstractNote",
  "date",
  "publicationTitle",
  "journalAbbreviation",
  "DOI",
  "url",
  "pages",
  "volume",
  "issue",
  "publisher",
  "place",
  "ISBN",
  "ISSN",
  "language",
  "shortTitle",
];

function resolveZotero() {
  const zotero =
    resolveRuntimeZotero() ||
    (typeof Zotero !== "undefined" ? Zotero : undefined);
  if (!zotero) {
    throw new Error("Zotero runtime is unavailable in host capability broker");
  }
  return zotero;
}

function trimText(value: unknown, limit = SUMMARY_TEXT_LIMIT) {
  const text = String(value ?? "").trim();
  if (!text) {
    return "";
  }
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function escapeAttribute(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function parsePositiveInteger(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function assertJsonValue(
  value: unknown,
  _path = "$",
): asserts value is JsonValue {
  assertWorkflowHostStrictJsonValue(value);
}

function strictJsonObject(value: object): JsonObject {
  assertWorkflowHostStrictJsonValue(value);
  return value as JsonObject;
}

function capabilityError<Code extends ZoteroHostCapabilityErrorCode>(
  code: Code,
  message: string,
  details: WorkflowHostErrorDetailsByCode[Code],
  retryable = false,
) {
  return new ZoteroHostCapabilityError(code, message, details, retryable);
}

function invalidRefError(
  kind: "item" | "note" | "collection",
  reason: WorkflowHostErrorDetailsByCode["invalid_ref"]["reason"],
  message: string,
) {
  return capabilityError("invalid_ref", message, { kind, reason });
}

function notFoundError(
  kind: "item" | "note" | "collection" | "saved-search",
  ref?: ZoteroHostItemRefInput | ZoteroHostCollectionRefInput | null,
) {
  return capabilityError("not_found", `${kind} not found`, {
    kind,
    ...(ref?.key ? { opaqueKey: ref.key } : {}),
  });
}

function navigationUnavailableError(message: string) {
  return capabilityError("unavailable", message, { reason: "navigation" });
}

function parseBooleanInput(value: unknown) {
  if (value === true || value === false) {
    return value;
  }
  const normalized = trimText(value).toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  return false;
}

function normalizeLibraryId(value: unknown) {
  const explicit = parsePositiveInteger(value);
  if (explicit) {
    return explicit;
  }
  return parsePositiveInteger(resolveZotero().Libraries?.userLibraryID) || 1;
}

function isRawZoteroItem(value: unknown): value is Zotero.Item {
  return !!(
    value &&
    typeof value === "object" &&
    ("getField" in value || "itemType" in value) &&
    ("id" in value || "key" in value)
  );
}

function readField(
  item: Zotero.Item,
  field: string,
  limit = SUMMARY_TEXT_LIMIT,
) {
  try {
    return trimText(item.getField?.(field), limit);
  } catch {
    return "";
  }
}

function getItemTitle(item: Zotero.Item) {
  return (
    readField(item, "title") ||
    trimText(
      (
        item as unknown as { getDisplayTitle?: () => unknown }
      ).getDisplayTitle?.(),
    )
  );
}

function getCreators(item: Zotero.Item) {
  const source = item as unknown as {
    getCreators?: () => Array<{
      firstName?: string;
      lastName?: string;
      name?: string;
      creatorType?: string;
    }>;
    firstCreator?: string;
  };
  try {
    const creators = source.getCreators?.() || [];
    const names = creators
      .map((creator) =>
        trimText(
          [creator.firstName, creator.lastName].filter(Boolean).join(" ") ||
            creator.name ||
            creator.lastName ||
            creator.firstName,
        ),
      )
      .filter(Boolean);
    if (names.length > 0) {
      return names.slice(0, 10);
    }
  } catch {
    // fall through to firstCreator
  }
  const firstCreator = trimText(source.firstCreator);
  return firstCreator ? [firstCreator] : [];
}

function getYear(date: string) {
  const match = date.match(/\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/);
  return match?.[1] || "";
}

function getTags(item: Zotero.Item) {
  try {
    return (item.getTags?.() || [])
      .map((entry: { tag?: unknown }) => trimText(entry?.tag, TAG_TEXT_LIMIT))
      .filter(Boolean)
      .slice(0, TAG_LIMIT_MAX);
  } catch {
    return [];
  }
}

function getCollections(item: Zotero.Item) {
  try {
    const collections = (item.getCollections?.() || []) as unknown[];
    if (!Array.isArray(collections)) {
      return [];
    }
    const result: Array<number | string> = [];
    for (const entry of collections) {
      if (typeof entry === "number" && Number.isFinite(entry) && entry > 0) {
        result.push(Math.floor(entry));
      } else if (typeof entry === "string" && entry.trim()) {
        result.push(entry.trim());
      }
      if (result.length >= TARGET_LIMIT_MAX) break;
    }
    return result;
  } catch {
    return [];
  }
}

function getParentSummary(item: Zotero.Item) {
  const parentId = parsePositiveInteger(
    (item as unknown as { parentItemID?: unknown; parentID?: unknown })
      .parentItemID || (item as unknown as { parentID?: unknown }).parentID,
  );
  if (!parentId) {
    return undefined;
  }
  const parent = resolveZotero().Items.get(parentId);
  if (!parent) {
    return undefined;
  }
  return {
    id: parsePositiveInteger(parent.id),
    key: trimText(parent.key),
    title: getItemTitle(parent),
  };
}

export function serializeZoteroItemSummary(
  item: Zotero.Item,
): ZoteroHostItemSummaryDto {
  const date = readField(item, "date");
  let parentSummary: ReturnType<typeof getParentSummary> | undefined;
  try {
    parentSummary = getParentSummary(item);
  } catch {
    parentSummary = undefined;
  }
  return {
    id: parsePositiveInteger(item.id),
    key: trimText(item.key),
    libraryId: normalizeLibraryId(
      (item as unknown as { libraryID?: unknown }).libraryID,
    ),
    itemType: trimText(item.itemType),
    title: getItemTitle(item),
    creators: getCreators(item),
    year: getYear(date),
    date,
    publicationTitle: readField(item, "publicationTitle"),
    tags: getTags(item),
    collections: getCollections(item),
    ...(parentSummary
      ? {
          parent: {
            id: parentSummary.id,
            key: parentSummary.key,
          },
        }
      : {}),
  };
}

function serializeItemDetail(item: Zotero.Item): ZoteroHostItemDetailDto {
  const fields: Record<string, string | number | boolean> = {};
  for (const field of DETAIL_FIELDS) {
    const value = readField(item, field, FIELD_TEXT_LIMIT);
    if (value) {
      fields[field] = value;
    }
  }
  let noteCount = 0;
  let attachmentCount = 0;
  try {
    noteCount = (item.getNotes?.() || []).length;
  } catch {
    noteCount = 0;
  }
  try {
    attachmentCount = (item.getAttachments?.() || []).length;
  } catch {
    attachmentCount = 0;
  }
  const detail = {
    ...serializeZoteroItemSummary(item),
    fields,
    noteCount,
    attachmentCount,
    relatedItemKeys: Array.isArray(
      (item as unknown as { relatedItems?: unknown }).relatedItems,
    )
      ? ((item as unknown as { relatedItems: string[] }).relatedItems || [])
          .map((entry) => trimText(entry))
          .filter(Boolean)
      : [],
  };
  return {
    ...detail,
    revision: hashSynthesisContractCanonicalJson(detail),
  };
}

function canonicalReadFailure(
  kind: "item" | "note" | "attachment" | "annotation" | "collection",
) {
  return capabilityError(
    "execution_failed",
    `${kind} read is incomplete`,
    {
      phase: "read",
      recovery: "retry_same_operation",
    },
    true,
  );
}

function canonicalItemRef(item: Zotero.Item): ZoteroHostItemRefInput;
function canonicalItemRef(ref: ZoteroHostItemRefInput): ZoteroHostItemRefInput;
function canonicalItemRef(
  value: Zotero.Item | ZoteroHostItemRefInput,
): ZoteroHostItemRefInput {
  if (isRawZoteroItem(value)) {
    const ref = {
      libraryId: parsePositiveInteger((value as any).libraryID),
      key: String((value as any).key || "").trim(),
    };
    assertPortableRef(ref, "item");
    return ref;
  }
  const ref = value as ZoteroHostItemRefInput;
  const libraryId = parsePositiveInteger(ref?.libraryId);
  const key = trimText(ref?.key, 64);
  if (!libraryId || !key) {
    throw capabilityError("invalid_ref", "item ref is invalid", {
      kind: "item",
      reason: !libraryId ? "invalid_library_id" : "invalid_key",
    });
  }
  return { libraryId, key };
}

function isRawZoteroCollection(value: unknown): value is Zotero.Collection {
  return !!(
    value &&
    typeof value === "object" &&
    ("libraryID" in value ||
      typeof (value as { getChildItems?: unknown }).getChildItems ===
        "function")
  );
}

function canonicalCollectionRef(
  collection: Zotero.Collection,
): ZoteroHostCollectionRefInput;
function canonicalCollectionRef(
  ref: ZoteroHostCollectionRefInput,
): ZoteroHostCollectionRefInput;
function canonicalCollectionRef(
  value: Zotero.Collection | ZoteroHostCollectionRefInput,
): ZoteroHostCollectionRefInput {
  if (isRawZoteroCollection(value)) {
    const ref = {
      libraryId: parsePositiveInteger((value as any).libraryID),
      key: String((value as any).key || "").trim(),
    };
    assertPortableRef(ref, "collection");
    return ref;
  }
  const ref = value as ZoteroHostCollectionRefInput;
  const libraryId = parsePositiveInteger(ref?.libraryId);
  const key = trimText(ref?.key, 64);
  if (!libraryId || !key) {
    throw capabilityError("invalid_ref", "collection ref is invalid", {
      kind: "collection",
      reason: !libraryId ? "invalid_library_id" : "invalid_key",
    });
  }
  return { libraryId, key };
}

function canonicalRevision(item: Zotero.Item) {
  let jsonVersion: unknown;
  try {
    jsonVersion = (item as any).toJSON?.()?.version;
  } catch {
    throw canonicalReadFailure("item");
  }
  const value =
    (item as any).version ?? (item as any).dateModified ?? jsonVersion;
  if (value === undefined || value === null || String(value).trim() === "") {
    throw canonicalReadFailure("item");
  }
  return String(value);
}

function canonicalField(
  item: Zotero.Item,
  field: string,
  limit = FIELD_TEXT_LIMIT,
) {
  let raw: unknown;
  try {
    if (typeof item.getField !== "function")
      throw new Error("missing getField");
    raw = item.getField(field);
  } catch {
    throw canonicalReadFailure("item");
  }
  const value = String(raw ?? "").trim();
  if (value.length > limit) {
    throw capabilityError("resource_limited", "item field exceeds the limit", {
      resource: "characters",
      limit,
      observed: value.length,
    });
  }
  return value;
}

function canonicalTitle(item: Zotero.Item) {
  const title = canonicalField(item, "title");
  if (title) return title;
  try {
    const displayTitle = String((item as any).getDisplayTitle?.() ?? "").trim();
    if (displayTitle.length > FIELD_TEXT_LIMIT) {
      throw capabilityError(
        "resource_limited",
        "item title exceeds the limit",
        {
          resource: "characters",
          limit: FIELD_TEXT_LIMIT,
          observed: displayTitle.length,
        },
      );
    }
    return displayTitle;
  } catch (error) {
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("item");
  }
}

function canonicalItemState(item: Zotero.Item): "active" | "trashed" {
  const trashed =
    typeof (item as any).isDeleted === "function"
      ? (item as any).isDeleted() === true
      : (item as any).deleted === true;
  return trashed ? "trashed" : "active";
}

function canonicalParentRef(item: Zotero.Item): ZoteroHostItemRefInput | null {
  const parentId = parsePositiveInteger(
    (item as any).parentItemID ?? (item as any).parentID,
  );
  if (!parentId) return null;
  const parent = resolveZotero().Items.get(parentId);
  if (!parent) throw canonicalReadFailure("item");
  return canonicalItemRef(parent);
}

function compareCanonicalTextCodeUnits(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function canonicalTags(item: Zotero.Item) {
  let raw: unknown;
  try {
    raw = item.getTags?.();
  } catch {
    throw canonicalReadFailure("item");
  }
  if (!Array.isArray(raw)) throw canonicalReadFailure("item");
  if (raw.length > TAG_LIMIT_MAX) {
    throw capabilityError("resource_limited", "item tags exceed the limit", {
      resource: "entries",
      limit: TAG_LIMIT_MAX,
      observed: raw.length,
    });
  }
  return raw.map((entry) => {
    const value = String((entry as any)?.tag ?? "").trim();
    if (!value || value.length > TAG_TEXT_LIMIT) {
      throw capabilityError("resource_limited", "item tag exceeds the limit", {
        resource: "characters",
        limit: TAG_TEXT_LIMIT,
        observed: value.length,
      });
    }
    return value;
  });
}

function failClosedMutationTags(
  item: Zotero.Item,
  ref: ZoteroHostItemRefInput,
): string[] {
  try {
    return canonicalTags(item);
  } catch (error) {
    if (
      error instanceof ZoteroHostCapabilityError &&
      error.code === "resource_limited"
    ) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "resource_limited",
        "read",
        "none",
        error.details as WorkflowHostErrorDetailsByCode["resource_limited"],
        error.message,
        [{ kind: "item", ref }],
      );
    }
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "read",
      "retry_same_operation",
      { phase: "read", recovery: "retry_same_operation" },
      "current item tags could not be read completely",
      [{ kind: "item", ref }],
    );
  }
}

function canonicalCreatorsFromRaw(raw: unknown, limit: number): CreatorDto[] {
  if (!Array.isArray(raw)) throw canonicalReadFailure("item");
  if (raw.length > limit) {
    throw capabilityError(
      "resource_limited",
      "item creators exceed the limit",
      {
        resource: "entries",
        limit,
        observed: raw.length,
      },
    );
  }
  return raw.map((creator: any) => {
    const creatorType = String(creator?.creatorType || "").trim();
    if (!creatorType) throw canonicalReadFailure("item");
    if (creator?.representation === "single_field") {
      const name = String(creator?.name || "").trim();
      if (!name) throw canonicalReadFailure("item");
      return { representation: "single_field", creatorType, name };
    }
    if (creator?.representation === "two_field") {
      const firstName = String(creator?.firstName || "").trim();
      const lastName = String(creator?.lastName || "").trim();
      if (!firstName && !lastName) throw canonicalReadFailure("item");
      return {
        representation: "two_field",
        creatorType,
        firstName,
        lastName,
      };
    }
    const name = String(creator?.name || "").trim();
    if (name) {
      return { representation: "single_field", creatorType, name };
    }
    const firstName = String(creator?.firstName || "").trim();
    const lastName = String(creator?.lastName || "").trim();
    if (!firstName && !lastName) throw canonicalReadFailure("item");
    return {
      representation: "two_field",
      creatorType,
      firstName,
      lastName,
    };
  });
}

function canonicalCreators(item: Zotero.Item): CreatorDto[] {
  let raw: unknown;
  try {
    raw = item.getCreatorsJSON();
  } catch {
    throw canonicalReadFailure("item");
  }
  return canonicalCreatorsFromRaw(raw, 1_000);
}

function canonicalCollectionRefs(item: Zotero.Item) {
  let raw: unknown;
  try {
    raw = item.getCollections?.();
  } catch {
    throw canonicalReadFailure("item");
  }
  if (!Array.isArray(raw)) throw canonicalReadFailure("item");
  if (raw.length > 10_000) {
    throw capabilityError(
      "resource_limited",
      "item collections exceed the limit",
      {
        resource: "entries",
        limit: 10_000,
        observed: raw.length,
      },
    );
  }
  return raw.map((value) => {
    const collection =
      typeof value === "number" || /^\d+$/u.test(String(value))
        ? resolveZotero().Collections?.get?.(Number(value))
        : resolveZotero().Collections?.getByLibraryAndKey?.(
            canonicalItemRef(item).libraryId,
            String(value),
          );
    if (!collection) throw canonicalReadFailure("collection");
    return canonicalCollectionRef(collection);
  });
}

function canonicalItemKind(item: Zotero.Item): ItemSummaryDto["kind"] {
  if (typeof item.isNote === "function" && item.isNote()) return "note";
  if (typeof item.isAttachment === "function" && item.isAttachment())
    return "attachment";
  const annotation =
    typeof (item as any).isAnnotation === "function"
      ? (item as any).isAnnotation()
      : Boolean((item as any).isAnnotation);
  if (annotation || String(item.itemType) === "annotation") {
    return "annotation";
  }
  const regular =
    typeof item.isRegularItem === "function"
      ? item.isRegularItem()
      : (item as any).isRegularItem;
  if (regular !== false) return "regular";
  throw capabilityError(
    "unsupported_operation",
    "unsupported Zotero item kind",
    {
      memberOrOperation: "library.getItemDetail",
    },
  );
}

function canonicalBase(item: Zotero.Item) {
  const itemType = String(item.itemType || "").trim();
  if (!itemType) throw canonicalReadFailure("item");
  return {
    ref: canonicalItemRef(item),
    itemType,
    title: canonicalTitle(item),
    parentRef: canonicalParentRef(item),
    state: canonicalItemState(item),
    revision: canonicalRevision(item),
    tags: canonicalTags(item),
    collectionRefs: canonicalCollectionRefs(item),
  };
}

function canonicalNoteText(item: Zotero.Item) {
  let html: unknown;
  try {
    html = (item as any).getNote?.();
  } catch {
    throw canonicalReadFailure("note");
  }
  if (typeof html !== "string" || html.length > NOTE_PAYLOAD_MAX_BYTES) {
    throw capabilityError(
      "resource_limited",
      "note content exceeds the limit",
      {
        resource: "characters",
        limit: NOTE_PAYLOAD_MAX_BYTES,
        observed: typeof html === "string" ? html.length : 0,
      },
    );
  }
  const text = html
    .replace(/<style[\s\S]*?<\/style>/giu, " ")
    .replace(/<script[\s\S]*?<\/script>/giu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return { html, text };
}

function canonicalRegularSummary(item: Zotero.Item): RegularItemSummaryDto {
  const base = canonicalBase(item);
  const date = canonicalField(item, "date");
  return {
    ...base,
    kind: "regular",
    creators: canonicalCreators(item),
    date,
    year: getYear(date) || null,
    publicationTitle: canonicalField(item, "publicationTitle"),
  };
}

function canonicalNoteSummary(item: Zotero.Item): NoteItemSummaryDto {
  const base = canonicalBase(item);
  const { html, text } = canonicalNoteText(item);
  return {
    ...base,
    kind: "note",
    textExcerpt: text.slice(0, NOTE_EXCERPT_DEFAULT),
    textLength: text.length,
    htmlLength: html.length,
  };
}

function canonicalAttachmentLinkMode(
  item: Zotero.Item,
): AttachmentItemSummaryDto["linkMode"] {
  let value: number;
  try {
    value = Number(
      (item as any).attachmentLinkMode ??
        (item as any).getAttachmentLinkMode?.(),
    );
  } catch {
    throw canonicalReadFailure("attachment");
  }
  if (value === 0) return "stored_file";
  if (value === 1) return "stored_url";
  if (value === 2) return "linked_file";
  if (value === 3) return "linked_url";
  if (value === 4) return "embedded_image";
  throw canonicalReadFailure("attachment");
}

async function canonicalAttachmentSummary(
  item: Zotero.Item,
  pathOverride?: string,
): Promise<AttachmentItemSummaryDto> {
  const base = canonicalBase(item);
  const linkMode = canonicalAttachmentLinkMode(item);
  let path = pathOverride || "";
  if (pathOverride === undefined && linkMode !== "linked_url") {
    try {
      path = String((await (item as any).getFilePathAsync?.()) || "").trim();
    } catch {
      throw canonicalReadFailure("attachment");
    }
  }
  return {
    ...base,
    kind: "attachment",
    filename:
      String((item as any).attachmentFilename || "").trim() ||
      path.split(/[\\/]/u).filter(Boolean).at(-1) ||
      null,
    contentType:
      String((item as any).attachmentContentType || "").trim() ||
      canonicalField(item, "contentType") ||
      null,
    linkMode,
    fileState: attachmentFileStateForPath(linkMode, path),
  };
}

function attachmentFileStateForPath(
  linkMode: AttachmentItemSummaryDto["linkMode"],
  path: string,
): AttachmentItemSummaryDto["fileState"] {
  if (linkMode === "linked_url") return "not_applicable";
  return path ? "available" : "missing";
}

function canonicalAnnotationSummary(
  item: Zotero.Item,
): AnnotationItemSummaryDto {
  const base = canonicalBase(item);
  return {
    ...base,
    kind: "annotation",
    annotationType:
      canonicalAnnotationTextField(item, "annotationType", FIELD_TEXT_LIMIT) ||
      "annotation",
    pageLabel:
      canonicalAnnotationTextField(
        item,
        "annotationPageLabel",
        FIELD_TEXT_LIMIT,
      ) || null,
    textExcerpt: canonicalAnnotationTextField(
      item,
      "annotationText",
      NOTE_HTML_INPUT_LIMIT,
    ).slice(0, NOTE_EXCERPT_DEFAULT),
  };
}

async function serializeCanonicalItemSummary(
  item: Zotero.Item,
): Promise<ItemSummaryDto> {
  switch (canonicalItemKind(item)) {
    case "regular":
      return canonicalRegularSummary(item);
    case "note":
      return canonicalNoteSummary(item);
    case "attachment":
      return canonicalAttachmentSummary(item);
    case "annotation":
      return canonicalAnnotationSummary(item);
  }
}

function canonicalTimestamp(
  item: Zotero.Item,
  field: "dateAdded" | "dateModified",
) {
  const value = String(
    (item as any)[field] ?? item.getField?.(field) ?? "",
  ).trim();
  if (!value) throw canonicalReadFailure("item");
  return value;
}

function canonicalRegularFields(item: Zotero.Item) {
  let json: unknown;
  try {
    json = (item as any).toJSON?.();
  } catch {
    throw canonicalReadFailure("item");
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw canonicalReadFailure("item");
  }
  const zotero = resolveZotero();
  const itemTypeId =
    parsePositiveInteger((item as any).itemTypeID) ||
    parsePositiveInteger(zotero.ItemTypes?.getID?.(item.itemType));
  if (!itemTypeId || typeof zotero.ItemFields?.getID !== "function") {
    throw canonicalReadFailure("item");
  }
  const fieldNames = Object.keys(json).filter((field) => {
    const fieldId = parsePositiveInteger(zotero.ItemFields.getID(field));
    return fieldId && isValidFieldForItemType(fieldId, itemTypeId);
  });
  const fields: Record<string, string> = {};
  for (const field of fieldNames) {
    const value = canonicalField(item, field);
    if (value) fields[field] = value;
  }
  return fields;
}

async function canonicalRegularDetail(
  item: Zotero.Item,
): Promise<RegularItemDetailDto> {
  const summary = canonicalRegularSummary(item);
  const fields = canonicalRegularFields(item);
  let related: unknown;
  try {
    related = (item as any).relatedItems || [];
  } catch {
    throw canonicalReadFailure("item");
  }
  if (!Array.isArray(related)) {
    throw canonicalReadFailure("item");
  }
  const relatedRefs = related.map((key) => {
    const target = resolveZotero().Items.getByLibraryAndKey(
      summary.ref.libraryId,
      String(key),
    );
    if (!target) throw canonicalReadFailure("item");
    return canonicalItemRef(target);
  });
  let childCounts: RegularItemDetailDto["childCounts"];
  try {
    const libraryId = summary.ref.libraryId;
    const parentItemId = parsePositiveInteger((item as any).id);
    const notes = await queryZoteroChildItemPage({
      domain: "notes",
      libraryId,
      parentItemId,
      limit: 1,
    });
    const attachments = await queryZoteroChildItemPage({
      domain: "attachments",
      libraryId,
      parentItemId,
      limit: 1,
    });
    const annotations = await queryZoteroAnnotationPage({
      libraryId,
      parentItemId,
      parentKind: "regular",
      limit: 1,
    });
    childCounts = {
      notes: notes.total,
      attachments: attachments.total,
      annotations: annotations.total,
    };
  } catch (error) {
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("item");
  }
  return {
    ...summary,
    fields,
    relatedRefs,
    childCounts,
    createdAt: canonicalTimestamp(item, "dateAdded"),
    modifiedAt: canonicalTimestamp(item, "dateModified"),
  };
}

function canonicalNoteSummaryDto(item: Zotero.Item): NoteSummaryDto {
  const summary = canonicalNoteSummary(item);
  return {
    ref: summary.ref,
    parentRef: summary.parentRef,
    title: summary.title,
    textExcerpt: summary.textExcerpt,
    textLength: summary.textLength,
    htmlLength: summary.htmlLength,
    revision: summary.revision,
  };
}

async function canonicalAttachmentRole(
  item: Zotero.Item,
): Promise<AttachmentDetailDto["role"]> {
  let role: AttachmentDetailDto["role"] =
    canonicalAttachmentLinkMode(item) === "embedded_image"
      ? "note_image"
      : "ordinary";
  const parentRef = canonicalParentRef(item);
  if (parentRef) {
    const parent = resolveItem(parentRef);
    if (parent?.isNote?.()) {
      let html = "";
      try {
        html = String((parent as any).getNote?.() || "");
      } catch {
        throw canonicalReadFailure("note");
      }
      const attachmentKey = trimText(item.key);
      const hasPayloadAnchor = Array.from(
        html.matchAll(/<img\b[^>]*>/giu),
      ).some((match) => {
        const tag = match[0];
        if (!/\bdata-zs-payload-anchor\s*=/iu.test(tag)) return false;
        const key = tag.match(
          /\bdata-attachment-key\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu,
        );
        return trimText(key?.[1] || key?.[2] || key?.[3]) === attachmentKey;
      });
      if (hasPayloadAnchor) {
        role = "note_payload";
      }
    }
  }
  return role;
}

async function canonicalAttachmentDetail(
  item: Zotero.Item,
  pathOverride?: string,
): Promise<AttachmentDetailDto> {
  const summary = await canonicalAttachmentSummary(item, pathOverride);
  let path = pathOverride || "";
  if (pathOverride === undefined && summary.fileState !== "not_applicable") {
    try {
      path = String((await (item as any).getFilePathAsync?.()) || "").trim();
    } catch {
      throw canonicalReadFailure("attachment");
    }
  }
  const role = await canonicalAttachmentRole(item);
  return {
    ref: summary.ref,
    parentRef: summary.parentRef,
    revision: summary.revision,
    title: summary.title,
    filename: summary.filename,
    contentType: summary.contentType,
    charset: canonicalField(item, "charset") || null,
    url: canonicalField(item, "url") || null,
    linkMode: summary.linkMode,
    role,
    createdAt: canonicalTimestamp(item, "dateAdded"),
    file:
      summary.fileState === "available"
        ? {
            state: "available",
            path,
            sizeBytes: Math.max(0, Number((item as any).fileSize) || 0),
            modifiedAt: null,
          }
        : summary.fileState === "missing"
          ? { state: "missing" }
          : { state: "not_applicable" },
  };
}

async function readAttachmentPathOutsideHostSlice(
  item: Zotero.Item,
  linkMode: AttachmentItemSummaryDto["linkMode"],
) {
  if (linkMode === "linked_url") return "";
  try {
    return String((await (item as any).getFilePathAsync?.()) || "").trim();
  } catch (error) {
    if (isWorkflowExportFatalError(error)) throw error;
    throw canonicalReadFailure("attachment");
  }
}

function annotationField(item: Zotero.Item, name: string) {
  try {
    return (item as any)[name] ?? item.getField?.(name) ?? "";
  } catch {
    throw canonicalReadFailure("annotation");
  }
}

function canonicalAnnotationTextField(
  item: Zotero.Item,
  name: string,
  limit: number,
) {
  const value = String(annotationField(item, name) ?? "").trim();
  if (value.length > limit) {
    throw capabilityError(
      "resource_limited",
      "annotation field exceeds the limit",
      {
        resource: "characters",
        limit,
        observed: value.length,
      },
    );
  }
  return value;
}

function canonicalAnnotationDetail(item: Zotero.Item): AnnotationDetailDto {
  const ref = canonicalItemRef(item);
  const attachmentRef = canonicalParentRef(item);
  if (!attachmentRef) throw canonicalReadFailure("annotation");
  const attachment = requireItem(attachmentRef, "attachment");
  if (!attachment.isAttachment?.()) throw canonicalReadFailure("attachment");
  const itemRef = canonicalParentRef(attachment) || attachmentRef;
  const rawPosition = annotationField(item, "annotationPosition");
  let position: JsonObject | null = null;
  if (rawPosition) {
    try {
      if (
        typeof rawPosition === "string" &&
        rawPosition.length > NOTE_HTML_INPUT_LIMIT
      ) {
        throw capabilityError(
          "resource_limited",
          "annotation position exceeds the limit",
          {
            resource: "characters",
            limit: NOTE_HTML_INPUT_LIMIT,
            observed: rawPosition.length,
          },
        );
      }
      const parsed =
        typeof rawPosition === "string" ? JSON.parse(rawPosition) : rawPosition;
      assertJsonValue(parsed, "annotation position");
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
        throw new Error("invalid annotation position");
      }
      position = parsed as JsonObject;
    } catch (error) {
      if (error instanceof ZoteroHostCapabilityError) throw error;
      throw canonicalReadFailure("annotation");
    }
  }
  const rawPageIndex = canonicalAnnotationTextField(
    item,
    "annotationPageIndex",
    32,
  );
  const pageIndexValue = rawPageIndex ? Number(rawPageIndex) : null;
  if (
    pageIndexValue !== null &&
    (!Number.isSafeInteger(pageIndexValue) || pageIndexValue < 0)
  ) {
    throw canonicalReadFailure("annotation");
  }
  return {
    ref,
    itemRef,
    attachmentRef,
    revision: canonicalRevision(item),
    annotationType:
      canonicalAnnotationTextField(item, "annotationType", FIELD_TEXT_LIMIT) ||
      "annotation",
    text: canonicalAnnotationTextField(
      item,
      "annotationText",
      NOTE_HTML_INPUT_LIMIT,
    ),
    comment: canonicalAnnotationTextField(
      item,
      "annotationComment",
      NOTE_HTML_INPUT_LIMIT,
    ),
    color:
      canonicalAnnotationTextField(item, "annotationColor", FIELD_TEXT_LIMIT) ||
      null,
    location: {
      pageIndex: pageIndexValue,
      pageLabel:
        canonicalAnnotationTextField(
          item,
          "annotationPageLabel",
          FIELD_TEXT_LIMIT,
        ) || null,
      sortIndex: canonicalAnnotationTextField(
        item,
        "annotationSortIndex",
        FIELD_TEXT_LIMIT,
      ),
      position,
    },
    tags: canonicalTags(item),
    createdAt: canonicalTimestamp(item, "dateAdded"),
    modifiedAt: canonicalTimestamp(item, "dateModified"),
  };
}

async function serializeCanonicalItemDetail(
  item: Zotero.Item,
  attachmentPath?: string,
): Promise<ItemDetailDto> {
  switch (canonicalItemKind(item)) {
    case "regular":
      return {
        kind: "regular",
        item: await canonicalRegularDetail(item),
      };
    case "note":
      return { kind: "note", item: canonicalNoteSummaryDto(item) };
    case "attachment":
      return {
        kind: "attachment",
        item: await canonicalAttachmentDetail(item, attachmentPath),
      };
    case "annotation":
      return { kind: "annotation", item: canonicalAnnotationDetail(item) };
  }
}

type MetadataIdentifierType = MetadataLookupRequestDto["type"];

const METADATA_INPUT_CHARACTER_LIMIT = 2_048;
const METADATA_TRANSLATOR_LIMIT = 32;
const METADATA_TRANSLATOR_ID_LIMIT = 128;
const METADATA_TRANSLATOR_LABEL_LIMIT = 256;
const METADATA_CANDIDATE_LIMIT = 64;
const METADATA_RESPONSE_BYTE_LIMIT = 4 * 1024 * 1024;

function isbn13CheckDigit(value: string) {
  const sum = [...value].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  );
  return String((10 - (sum % 10)) % 10);
}

const METADATA_IDENTIFIER_NORMALIZERS: Record<
  MetadataIdentifierType,
  (value: string) => string
> = {
  DOI(value) {
    const normalized = value
      .trim()
      .replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, "")
      .replace(/^doi:\s*/iu, "")
      .toLowerCase();
    return /^10\.\d{4,9}\/\S+$/u.test(normalized) ? normalized : "";
  },
  ISBN(value) {
    const normalized = value
      .trim()
      .replace(/^https?:\/\/(?:openlibrary\.org|isbnsearch\.org)\/isbn\//iu, "")
      .replace(/^isbn(?:-1[03])?:\s*/iu, "")
      .replace(/[\s-]/gu, "")
      .toUpperCase();
    if (/^\d{13}$/u.test(normalized)) {
      return isbn13CheckDigit(normalized.slice(0, 12)) === normalized[12]
        ? normalized
        : "";
    }
    if (!/^\d{9}[\dX]$/u.test(normalized)) return "";
    const checksum = [...normalized].reduce(
      (total, digit, index) =>
        total + (digit === "X" ? 10 : Number(digit)) * (10 - index),
      0,
    );
    if (checksum % 11 !== 0) return "";
    const prefix = `978${normalized.slice(0, 9)}`;
    return `${prefix}${isbn13CheckDigit(prefix)}`;
  },
  arXiv(value) {
    const normalized = value
      .trim()
      .replace(/^arxiv:\s*/iu, "")
      .replace(/^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\//iu, "")
      .replace(/\.pdf(?:[?#].*)?$/iu, "")
      .replace(/[?#].*$/u, "")
      .replace(/v\d+$/iu, "")
      .toLowerCase();
    return /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})$/u.test(
      normalized,
    )
      ? normalized
      : "";
  },
  PMID(value) {
    const normalized = value
      .trim()
      .replace(/^pmid:\s*/iu, "")
      .replace(/^https?:\/\/(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov\//iu, "")
      .replace(/[/?#].*$/u, "");
    return /^\d{1,12}$/u.test(normalized) ? normalized : "";
  },
};

function normalizeMetadataRequest(value: unknown): {
  type: MetadataIdentifierType;
  normalizedIdentifier: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw capabilityError("invalid_request", "metadata lookup is invalid", {
      reason: "invalid_type",
    });
  }
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  const extra = keys.find((key) => key !== "type" && key !== "value");
  if (extra || keys.length !== 2) {
    throw capabilityError("invalid_request", "metadata lookup is invalid", {
      reason: "invalid_schema",
      ...(extra ? { field: extra } : {}),
    });
  }
  if (
    input.type !== "DOI" &&
    input.type !== "ISBN" &&
    input.type !== "arXiv" &&
    input.type !== "PMID"
  ) {
    throw capabilityError("invalid_request", "metadata type is invalid", {
      reason: "unsupported_value",
      field: "type",
    });
  }
  if (typeof input.value !== "string" || !input.value.trim()) {
    throw capabilityError("invalid_request", "metadata value is invalid", {
      reason:
        typeof input.value === "string" ? "invalid_value" : "invalid_type",
      field: "value",
    });
  }
  if (input.value.length > METADATA_INPUT_CHARACTER_LIMIT) {
    throw capabilityError("invalid_request", "metadata value is too long", {
      reason: "invalid_value",
      field: "value",
    });
  }
  const normalizedIdentifier = METADATA_IDENTIFIER_NORMALIZERS[input.type](
    input.value,
  );
  if (!normalizedIdentifier) {
    throw capabilityError("invalid_request", "metadata value is invalid", {
      reason: input.type === "ISBN" ? "checksum_failed" : "invalid_format",
      field: "value",
    });
  }
  return { type: input.type, normalizedIdentifier };
}

function serializeMetadataTranslators(
  raw: unknown,
): MetadataTranslationEvidenceDto["translators"] {
  if (!Array.isArray(raw)) {
    throw capabilityError("execution_failed", "translator list is invalid", {
      phase: "adapter",
      recovery: "retry_same_operation",
    });
  }
  if (raw.length > METADATA_TRANSLATOR_LIMIT) {
    throw capabilityError("resource_limited", "translator limit exceeded", {
      resource: "translators",
      limit: METADATA_TRANSLATOR_LIMIT,
      observed: raw.length,
    });
  }
  return raw.map((value) => {
    const translator = value as Record<string, unknown>;
    const id = String(translator?.translatorID ?? "").trim();
    const label = String(translator?.label ?? "").trim();
    for (const [text, limit] of [
      [id, METADATA_TRANSLATOR_ID_LIMIT],
      [label, METADATA_TRANSLATOR_LABEL_LIMIT],
    ] as const) {
      if (text.length > limit) {
        throw capabilityError(
          "resource_limited",
          "translator text exceeds the limit",
          {
            resource: "characters",
            limit,
            observed: text.length,
          },
        );
      }
    }
    return { id, label };
  });
}

function readMetadataCandidateField(
  source: Record<string, unknown>,
  field: string,
) {
  let raw: unknown;
  try {
    const fields = source.fields as Record<string, unknown> | undefined;
    const data = source.data as Record<string, unknown> | undefined;
    raw =
      typeof (source as { getField?: unknown }).getField === "function"
        ? (source as { getField: (name: string) => unknown }).getField(field)
        : (fields?.[field] ?? data?.[field] ?? source[field]);
  } catch {
    throw canonicalReadFailure("item");
  }
  const text = String(raw ?? "").trim();
  if (text.length > FIELD_TEXT_LIMIT) {
    throw capabilityError("resource_limited", "item field exceeds the limit", {
      resource: "characters",
      limit: FIELD_TEXT_LIMIT,
      observed: text.length,
    });
  }
  return text;
}

function serializeMetadataItem(item: unknown): PortableRegularItemDto {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw canonicalReadFailure("item");
  }
  const source = item as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const field of [...DETAIL_FIELDS, "archiveID", "PMID", "extra"]) {
    const text = readMetadataCandidateField(source, field);
    if (text) fields[field] = text;
  }
  let rawCreators: unknown = source.creators;
  try {
    if (
      typeof (source as { getCreators?: unknown }).getCreators === "function"
    ) {
      rawCreators = (source as { getCreators: () => unknown }).getCreators();
    }
  } catch {
    throw canonicalReadFailure("item");
  }
  const itemType = String(source.itemType ?? "journalArticle").trim();
  if (!itemType || itemType.length > FIELD_TEXT_LIMIT) {
    throw canonicalReadFailure("item");
  }
  return {
    schema: "zotero-agents.portable-regular-item.v1",
    itemType,
    fields,
    creators: canonicalCreatorsFromRaw(rawCreators ?? [], 100),
    tags: [],
  };
}

function metadataCandidateMatches(
  type: MetadataIdentifierType,
  normalizedIdentifier: string,
  item: PortableRegularItemDto,
) {
  const field =
    type === "arXiv" ? "archiveID" : type === "PMID" ? "PMID" : type;
  return (
    METADATA_IDENTIFIER_NORMALIZERS[type](item.fields[field] ?? "") ===
    normalizedIdentifier
  );
}

function boundedMetadataResult(result: MetadataLookupResultDto) {
  const bytes = new TextEncoder().encode(JSON.stringify(result)).byteLength;
  if (bytes > METADATA_RESPONSE_BYTE_LIMIT) {
    throw capabilityError(
      "resource_limited",
      "metadata result exceeds the limit",
      {
        resource: "response_bytes",
        limit: METADATA_RESPONSE_BYTE_LIMIT,
        observed: bytes,
      },
    );
  }
  return result;
}

async function translateMetadataIdentifier(
  args: MetadataLookupRequestDto,
  control: WorkflowCallControl = {},
): Promise<MetadataLookupResultDto> {
  throwIfWorkflowCallCanceled(control);
  const { type, normalizedIdentifier } = normalizeMetadataRequest(args);
  const Translate = (resolveZotero() as any).Translate;
  if (!Translate?.Search) {
    throw capabilityError(
      "unavailable",
      "metadata translation is unavailable",
      {
        reason: "capability",
      },
    );
  }

  try {
    const translate = await withZoteroHostSlice(control, () => {
      const instance = new Translate.Search();
      if (type === "ISBN") {
        if (typeof instance.setSearch !== "function") {
          throw capabilityError(
            "unavailable",
            "metadata translation is unavailable",
            { reason: "capability" },
          );
        }
        instance.setSearch({ itemType: "book", ISBN: normalizedIdentifier });
      } else {
        if (typeof instance.setIdentifier !== "function") {
          throw capabilityError(
            "unavailable",
            "metadata translation is unavailable",
            { reason: "capability" },
          );
        }
        instance.setIdentifier({ [type]: normalizedIdentifier });
      }
      if (typeof instance.getTranslators !== "function") {
        throw capabilityError(
          "unavailable",
          "metadata translation is unavailable",
          { reason: "capability" },
        );
      }
      return instance;
    });
    const rawTranslators = await translate.getTranslators();
    throwIfWorkflowCallCanceled(control);
    const translators = serializeMetadataTranslators(rawTranslators);
    const emptyEvidence: MetadataTranslationEvidenceDto = {
      normalizedIdentifier,
      candidateCount: 0,
      matchingCandidateCount: 0,
      translators,
    };
    if (rawTranslators.length === 0) {
      return boundedMetadataResult({
        outcome: "not_found",
        reason: "no_translator",
        evidence: emptyEvidence,
      });
    }
    if (
      typeof translate.setTranslator !== "function" ||
      typeof translate.translate !== "function"
    ) {
      throw capabilityError(
        "unavailable",
        "metadata translation is unavailable",
        {
          reason: "capability",
        },
      );
    }
    await withZoteroHostSlice(control, () =>
      translate.setTranslator(rawTranslators),
    );
    const rawItems = await translate.translate({
      libraryID: false,
      saveAttachments: false,
    });
    throwIfWorkflowCallCanceled(control);
    if (!Array.isArray(rawItems)) {
      throw capabilityError(
        "execution_failed",
        "translator result is invalid",
        {
          phase: "adapter",
          recovery: "retry_same_operation",
        },
      );
    }
    if (rawItems.length > METADATA_CANDIDATE_LIMIT) {
      throw capabilityError("resource_limited", "candidate limit exceeded", {
        resource: "candidates",
        limit: METADATA_CANDIDATE_LIMIT,
        observed: rawItems.length,
      });
    }
    const candidates = await withZoteroHostSlice(control, () =>
      rawItems.map(serializeMetadataItem),
    );
    throwIfWorkflowCallCanceled(control);
    const matches = candidates.filter((item) =>
      metadataCandidateMatches(type, normalizedIdentifier, item),
    );
    const evidence: MetadataTranslationEvidenceDto = {
      normalizedIdentifier,
      candidateCount: candidates.length,
      matchingCandidateCount: matches.length,
      translators,
    };
    if (matches.length === 1) {
      return boundedMetadataResult({
        outcome: "matched",
        item: matches[0],
        evidence,
      });
    }
    if (matches.length > 1) {
      return boundedMetadataResult({
        outcome: "ambiguous",
        candidates: matches,
        evidence,
      });
    }
    return boundedMetadataResult({
      outcome: "not_found",
      reason: candidates.length === 0 ? "no_candidate" : "identifier_mismatch",
      evidence,
    });
  } catch (error) {
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw capabilityError(
      "execution_failed",
      "metadata translation failed",
      {
        phase: "adapter",
        recovery: "retry_same_operation",
      },
      true,
    );
  }
}

function countChildItems(
  item: Zotero.Item,
  getter: "getNotes" | "getAttachments",
) {
  try {
    return ((item[getter]?.() || []) as unknown[]).length;
  } catch {
    return 0;
  }
}

function serializeLibraryItemSummary(
  item: Zotero.Item,
): ZoteroHostLibraryItemSummaryDto {
  return {
    ...serializeZoteroItemSummary(item),
    noteCount: countChildItems(item, "getNotes"),
    attachmentCount: countChildItems(item, "getAttachments"),
  };
}

function serializeLibrarySyncSnapshotItem(
  item: Zotero.Item,
): ZoteroHostLibrarySyncSnapshotItemDto {
  const summary = canonicalRegularSummary(item);
  const noteIds = getChildItemIds(item, "getNotes");
  const attachmentIds = getChildItemIds(item, "getAttachments");
  let annotationCount = 0;
  for (const attachmentId of attachmentIds) {
    const attachment = resolveZotero().Items.get(attachmentId);
    if (!attachment?.isFileAttachment()) continue;
    try {
      annotationCount += (
        (
          attachment as Zotero.Item & {
            getAnnotations?: () => unknown[];
          }
        ).getAnnotations?.() || []
      ).length;
    } catch {
      // A failed child read changes the basis into a failed snapshot later.
      throw capabilityError(
        "execution_failed",
        "snapshot annotation count could not be read",
        { phase: "read", recovery: "refresh_and_retry_new_operation" },
      );
    }
  }
  const modifiedAt = trimText(
    (item as Zotero.Item & { dateModified?: unknown; dateAdded?: unknown })
      .dateModified ||
      (item as Zotero.Item & { dateAdded?: unknown }).dateAdded,
    FIELD_TEXT_LIMIT,
  );
  const base = {
    ref: summary.ref,
    kind: "regular" as const,
    itemType: summary.itemType,
    title: summary.title,
    parentRef: summary.parentRef,
    state: "active" as const,
    tags: summary.tags,
    collectionRefs: summary.collectionRefs,
    creators: summary.creators,
    date: summary.date,
    year: summary.year,
    publicationTitle: summary.publicationTitle,
    identifiers: {
      doi: readField(item, "DOI") || null,
      isbn: readField(item, "ISBN") || null,
      issn: readField(item, "ISSN") || null,
      arxiv: readField(item, "arXiv") || null,
      pmid: readField(item, "PMID") || null,
    },
    url: readField(item, "url") || null,
    noteCount: noteIds.length,
    attachmentCount: attachmentIds.length,
    annotationCount,
    modifiedAt,
  };
  return {
    ...base,
    revision: hashSynthesisContractCanonicalJson(base),
  };
}

function getChildItemIds(
  item: Zotero.Item,
  getter: "getNotes" | "getAttachments",
) {
  const values = item[getter]?.() || [];
  if (!Array.isArray(values)) {
    throw capabilityError(
      "execution_failed",
      "snapshot child list is invalid",
      {
        phase: "read",
        recovery: "refresh_and_retry_new_operation",
      },
    );
  }
  return values
    .map((value) => parsePositiveInteger(value))
    .filter((value) => value > 0);
}

function htmlToText(html: string) {
  return trimText(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
    NOTE_TEXT_LIMIT,
  );
}

function extractNoteHtml(item: Zotero.Item, warnings: string[]) {
  try {
    return trimText(
      (item as unknown as { getNote?: () => unknown }).getNote?.(),
      NOTE_HTML_INPUT_LIMIT,
    );
  } catch (error) {
    warnings.push(
      `Failed to read note HTML: ${error instanceof Error ? error.message : String(error)}`,
    );
    return "";
  }
}

function noteParentWithWarnings(item: Zotero.Item, warnings: string[]) {
  try {
    return getParentSummary(item);
  } catch (error) {
    warnings.push(
      `Failed to read note parent: ${error instanceof Error ? error.message : String(error)}`,
    );
    return undefined;
  }
}

function serializeNote(item: Zotero.Item): ZoteroHostNoteDto {
  const warnings: string[] = [];
  const html = extractNoteHtml(item, warnings);
  const parent = noteParentWithWarnings(item, warnings);
  const text = htmlToText(html);
  return {
    id: parsePositiveInteger(item.id),
    key: trimText(item.key),
    libraryId: normalizeLibraryId(
      (item as unknown as { libraryID?: unknown }).libraryID,
    ),
    title: getItemTitle(item) || text.slice(0, 80),
    html,
    text,
    textExcerpt: trimText(text, NOTE_EXCERPT_DEFAULT),
    textLength: text.length,
    htmlLength: html.length,
    ...(parent ? { parent } : {}),
    ...(warnings.length ? { warnings } : {}),
  };
}

function getPayloadContent(block: ZoteroNotePayloadBlock) {
  if (block.errors?.length) {
    throw new Error(block.errors.join("; "));
  }
  if (block.format === "markdown") {
    return String(block.markdown || block.decodedText || "");
  }
  if (block.format === "json") {
    return JSON.stringify(block.payload, null, 2);
  }
  return String(block.decodedText || "");
}

async function serializeAttachment(
  item: Zotero.Item,
): Promise<ZoteroHostAttachmentDto> {
  const warnings: string[] = [];
  let path = "";
  try {
    path = trimText(
      await (
        item as unknown as { getFilePathAsync?: () => Promise<unknown> }
      ).getFilePathAsync?.(),
      FIELD_TEXT_LIMIT,
    );
  } catch (error) {
    warnings.push(
      `Failed to read attachment path: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const filename = path.split(/[\\/]/).filter(Boolean).pop() || "";
  let parent: ReturnType<typeof getParentSummary> | undefined;
  try {
    parent = getParentSummary(item);
  } catch (error) {
    warnings.push(
      `Failed to read attachment parent: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return {
    id: parsePositiveInteger(item.id),
    key: trimText(item.key),
    libraryId: normalizeLibraryId(
      (item as unknown as { libraryID?: unknown }).libraryID,
    ),
    title: getItemTitle(item),
    contentType: readField(item, "contentType"),
    path,
    filename,
    parent,
    warnings: warnings.length ? warnings : undefined,
  };
}

function childError(code: string, error: unknown): ZoteroHostCapabilityIssue {
  return {
    code,
    message: error instanceof Error ? error.message : String(error || code),
  };
}

function serializeCollection(
  collection: Zotero.Collection,
): ZoteroHostCollectionDto {
  const parentId = parsePositiveInteger(
    (
      collection as unknown as {
        parentID?: unknown;
        parentCollectionID?: unknown;
      }
    ).parentID ||
      (collection as unknown as { parentCollectionID?: unknown })
        .parentCollectionID,
  );
  const parent = parentId ? resolveZotero().Collections?.get?.(parentId) : null;
  const rawId = (collection as unknown as { id?: unknown }).id;
  const numericId = parsePositiveInteger(rawId);
  const stringId = typeof rawId === "string" ? rawId.trim() : "";
  return {
    id: numericId || stringId,
    key: trimText((collection as unknown as { key?: unknown }).key),
    name: trimText((collection as unknown as { name?: unknown }).name),
    libraryId: normalizeLibraryId(
      (collection as unknown as { libraryID?: unknown }).libraryID,
    ),
    ...(parentId ? { parentId } : {}),
    ...(parent
      ? { parentKey: trimText((parent as unknown as { key?: unknown }).key) }
      : {}),
  };
}

function serializeAnnotation(
  annotation: unknown,
  parent?: Zotero.Item | null,
): ZoteroHostAnnotationDto {
  const source = annotation as Record<string, unknown> & {
    getField?: (field: string) => unknown;
  };
  const readAnnotationField = (field: string) =>
    trimText(source[field] ?? source.getField?.(field), NOTE_EXCERPT_MAX);
  return {
    id: parsePositiveInteger(source.id),
    key: trimText(source.key),
    libraryId: normalizeLibraryId(source.libraryID),
    parentItemId:
      parsePositiveInteger(source.parentItemID ?? source.parentID) ||
      parsePositiveInteger(parent?.id),
    parentItemKey: trimText(parent?.key),
    type:
      readAnnotationField("annotationType") ||
      readAnnotationField("type") ||
      "annotation",
    text:
      readAnnotationField("annotationText") ||
      readAnnotationField("text") ||
      readAnnotationField("quote"),
    comment:
      readAnnotationField("annotationComment") ||
      readAnnotationField("comment") ||
      "",
    color:
      readAnnotationField("annotationColor") || readAnnotationField("color"),
    pageLabel:
      readAnnotationField("annotationPageLabel") ||
      readAnnotationField("pageLabel"),
    sortIndex:
      readAnnotationField("annotationSortIndex") ||
      readAnnotationField("sortIndex"),
  };
}

export async function getAllRegularZoteroItems(libraryId?: number | string) {
  const zotero = resolveZotero();
  const resolvedLibraryId = normalizeLibraryId(libraryId);
  if (typeof (zotero.Items as any).getAll !== "function") {
    throw new Error("Zotero.Items.getAll(libraryId) is not available");
  }
  try {
    const loaded = await (zotero.Items as any).getAll(resolvedLibraryId);
    if (!Array.isArray(loaded)) {
      throw new Error("Zotero.Items.getAll(libraryId) did not return an array");
    }
    return loaded.filter(isRegularVisibleItem);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Zotero.Items.getAll(${resolvedLibraryId}) failed: ${message}`,
    );
  }
}

function isRegularVisibleItem(item: Zotero.Item) {
  const note =
    typeof item.isNote === "function"
      ? item.isNote()
      : Boolean((item as any).isNote);
  const attachment =
    typeof item.isAttachment === "function"
      ? item.isAttachment()
      : Boolean((item as any).isAttachment);
  const regular =
    typeof item.isRegularItem === "function"
      ? item.isRegularItem()
      : !note && !attachment;
  const deleted =
    typeof (item as any).isDeleted === "function"
      ? (item as any).isDeleted()
      : Boolean((item as any).deleted);
  return regular && !deleted;
}

const ZOTERO_OBJECT_KEY_PATTERN = /^[A-Z0-9]{8}$/;

function assertPortableRef(
  ref: unknown,
  kind: "item" | "note" | "collection",
): asserts ref is ZoteroHostItemRefInput | ZoteroHostCollectionRefInput {
  if (
    !ref ||
    typeof ref !== "object" ||
    Array.isArray(ref) ||
    (Object.getPrototypeOf(ref) !== Object.prototype &&
      Object.getPrototypeOf(ref) !== null)
  ) {
    throw invalidRefError(
      kind,
      "invalid_shape",
      `${kind} ref must be portable`,
    );
  }
  const candidate = ref as Record<string, unknown>;
  const keys = Object.keys(candidate).sort();
  if (keys.length !== 2 || keys[0] !== "key" || keys[1] !== "libraryId") {
    throw invalidRefError(
      kind,
      "invalid_shape",
      `${kind} ref has an invalid shape`,
    );
  }
  if (
    typeof candidate.libraryId !== "number" ||
    !Number.isSafeInteger(candidate.libraryId) ||
    candidate.libraryId <= 0
  ) {
    throw invalidRefError(
      kind,
      "invalid_library_id",
      `${kind} ref has an invalid library id`,
    );
  }
  if (
    typeof candidate.key !== "string" ||
    !ZOTERO_OBJECT_KEY_PATTERN.test(candidate.key)
  ) {
    throw invalidRefError(
      kind,
      "invalid_key",
      `${kind} ref has an invalid key`,
    );
  }
}

function resolveItem(ref: ZoteroHostItemRefInput | undefined | null) {
  assertPortableRef(ref, "item");
  const zotero = resolveZotero();
  return zotero.Items.getByLibraryAndKey(ref.libraryId, ref.key) || null;
}

/** A published index may reference an item that is not in Zotero's object cache. */
async function loadEvidenceItem(ref: ZoteroHostItemRefInput) {
  assertPortableRef(ref, "item");
  return (
    (await resolveZotero().Items.getByLibraryAndKeyAsync(
      ref.libraryId,
      ref.key,
    )) || null
  );
}

function requireItem(
  ref: ZoteroHostItemRefInput | undefined | null,
  label = "item",
) {
  const item = resolveItem(ref);
  if (!item) {
    throw notFoundError("item", ref);
  }
  return item;
}

function requireNote(ref: ZoteroHostItemRefInput | undefined | null) {
  assertPortableRef(ref, "note");
  const zotero = resolveZotero();
  const item = zotero.Items.getByLibraryAndKey(ref.libraryId, ref.key) || null;
  if (!item) {
    throw notFoundError("note", ref);
  }
  if (!item.isNote?.()) {
    throw invalidRefError("note", "wrong_kind", "ref does not identify a note");
  }
  return item;
}

function resolveCollection(
  ref: ZoteroHostCollectionRefInput | undefined | null,
) {
  assertPortableRef(ref, "collection");
  const zotero = resolveZotero();
  return (
    zotero.Collections?.getByLibraryAndKey?.(ref.libraryId, ref.key) || null
  );
}

function resolveCollectionFromListArgs(args: ZoteroHostLibraryListArgs) {
  if (args.collection !== undefined) {
    return resolveCollection(args.collection);
  }
  if (args.collectionId !== undefined) {
    return (
      resolveZotero().Collections?.get?.(
        parsePositiveInteger(args.collectionId),
      ) || null
    );
  }
  if (args.collectionKey !== undefined) {
    return resolveCollection({
      libraryId: normalizeLibraryId(args.collectionLibraryId),
      key: args.collectionKey,
    });
  }
  return null;
}

function requireCollectionForList(args: ZoteroHostLibraryListArgs) {
  const hasCollectionRef =
    args.collection !== undefined ||
    args.collectionId !== undefined ||
    args.collectionKey !== undefined;
  if (!hasCollectionRef) {
    return null;
  }
  const collection = resolveCollectionFromListArgs(args);
  if (!collection) {
    throw notFoundError("collection", args.collection);
  }
  return collection;
}

function resolveCollectionHandlerRef(ref: ZoteroHostCollectionRefInput) {
  const collection = resolveCollection(ref);
  return (
    parsePositiveInteger(
      (collection as unknown as { id?: unknown } | null)?.id,
    ) || ref.key
  );
}

function validateFieldPatch(item: Zotero.Item, fields: unknown) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    throw new Error("fields must be a non-empty object");
  }
  const patch = fields as Record<string, unknown>;
  const entries = Object.entries(patch);
  if (entries.length === 0) {
    throw new Error("fields must be a non-empty object");
  }
  const normalized: Record<string, string | number | boolean | null> = {};
  for (const [field, value] of entries) {
    const fieldName = trimText(field);
    if (!fieldName) {
      throw new Error("field name must be non-empty");
    }
    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean" &&
      value !== null
    ) {
      throw new Error(`Invalid value for field: ${fieldName}`);
    }
    if (typeof value === "string" && value.length > FIELD_TEXT_LIMIT) {
      throw new Error(`Field value is too long: ${fieldName}`);
    }
    assertValidFieldForItem(item, fieldName);
    normalized[fieldName] = value;
  }
  return normalized;
}

/**
 * Metadata curation may carry a portable field set that spans item types. A
 * field unknown to Zotero is invalid input; a known field that the current
 * item type cannot store is simply outside this item's writable projection.
 * Keep that distinction here so preview, preflight, and the native write all
 * derive the same effective patch.
 */
function applicableMetadataFieldPatch(
  item: Zotero.Item,
  fields: Record<string, string | null>,
) {
  const zotero = resolveZotero();
  const applicable: Record<string, string | null> = {};
  for (const [field, value] of Object.entries(fields)) {
    const fieldName = trimText(field);
    if (!fieldName) throw new Error("field name must be non-empty");
    if (!zotero.ItemFields?.getID) {
      applicable[fieldName] = value;
      continue;
    }
    const fieldID = zotero.ItemFields.getID(fieldName);
    if (!fieldID) throw new Error(`Invalid field: ${fieldName}`);
    const itemTypeID =
      (item as unknown as { itemTypeID?: number }).itemTypeID ||
      zotero.ItemTypes?.getID?.(item.itemType);
    if (!itemTypeID) throw new Error(`Invalid item type: ${item.itemType}`);
    if (isValidFieldForItemType(Number(fieldID), Number(itemTypeID))) {
      applicable[fieldName] = value;
    }
  }
  return applicable;
}

function isValidFieldForItemType(fieldID: number, itemTypeID: number) {
  const zotero = resolveZotero();
  let isValid = zotero.ItemFields.isValidForType(fieldID, itemTypeID);
  if (!isValid) {
    const baseFieldID = zotero.ItemFields.getBaseIDFromTypeAndField(
      itemTypeID,
      fieldID,
    );
    if (baseFieldID) {
      const mappedFieldID = zotero.ItemFields.getFieldIDFromTypeAndBase(
        itemTypeID,
        baseFieldID,
      );
      isValid = Boolean(mappedFieldID);
    }
  }
  return isValid;
}

function itemTypeSupportsField(itemType: string, field: string) {
  const zotero = resolveZotero();
  const fieldID = zotero.ItemFields?.getID?.(field);
  const itemTypeID = zotero.ItemTypes?.getID?.(itemType);
  return Boolean(
    fieldID &&
    itemTypeID &&
    isValidFieldForItemType(Number(fieldID), Number(itemTypeID)),
  );
}

function assertValidFieldForItem(item: Zotero.Item, field: string) {
  const zotero = resolveZotero();
  if (!zotero.ItemFields?.getID) {
    return;
  }
  const fieldID = zotero.ItemFields.getID(field);
  if (!fieldID) {
    throw new Error(`Invalid field: ${field}`);
  }
  const itemTypeID =
    (item as unknown as { itemTypeID?: number }).itemTypeID ||
    zotero.ItemTypes?.getID?.(item.itemType);
  const isValid =
    Boolean(itemTypeID) &&
    isValidFieldForItemType(Number(fieldID), Number(itemTypeID));
  if (!isValid) {
    throw new Error(`Invalid field for item type: ${field}`);
  }
}

function normalizeTags(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("tags must be a non-empty array");
  }
  if (value.length > TAG_LIMIT_MAX) {
    throw new Error(`tags cannot exceed ${TAG_LIMIT_MAX} entries`);
  }
  const tags = value
    .map((entry) => trimText(entry, TAG_TEXT_LIMIT))
    .filter(Boolean);
  if (tags.length !== value.length || tags.length === 0) {
    throw new Error("tags must contain only non-empty strings");
  }
  return Array.from(new Set(tags));
}

function normalizeContent(value: unknown) {
  const content = String(value ?? "").trim();
  if (!content) {
    throw new Error("content must be non-empty");
  }
  if (content.length > NOTE_HTML_INPUT_LIMIT) {
    throw new Error(
      `content cannot exceed ${NOTE_HTML_INPUT_LIMIT} characters`,
    );
  }
  return content;
}

const NOTE_IMAGE_SLOT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function normalizeNoteContentInput(input: NoteContentInput) {
  if (!input || typeof input !== "object") {
    throw capabilityError("invalid_request", "note content is required", {
      reason: "invalid_type",
      field: "content",
    });
  }
  if (input.format !== "html" && input.format !== "text") {
    throw capabilityError("invalid_request", "note content format is invalid", {
      reason: "invalid_value",
      field: "content.format",
    });
  }
  let value: string;
  try {
    value = normalizeContent(input.value);
  } catch {
    throw capabilityError("invalid_request", "note content is invalid", {
      reason: "invalid_value",
      field: "content.value",
    });
  }
  if (/data-zs-(?:payload|note-kind|payload-anchor)\s*=/iu.test(value)) {
    throw capabilityError(
      "invalid_request",
      "ordinary note content uses a reserved managed marker",
      { reason: "unsupported_value", field: "content.value" },
    );
  }
  return normalizeNoteImageContent({ ...input, value });
}

function normalizeNoteImageContent(input: NoteContentInput) {
  const value = input.value;
  const embeddedImages = Array.isArray(input.embeddedImages)
    ? input.embeddedImages
    : [];
  if (input.format === "text" && embeddedImages.length > 0) {
    throw capabilityError(
      "invalid_request",
      "text note content cannot contain embedded images",
      { reason: "invalid_combination", field: "content.embeddedImages" },
    );
  }
  const bindings = new Map<
    string,
    { preparedImage: PreparedNoteImageRef; altText?: string }
  >();
  for (const [index, entry] of embeddedImages.entries()) {
    const slot = String(entry?.slot || "").trim();
    if (!NOTE_IMAGE_SLOT_PATTERN.test(slot)) {
      throw capabilityError("invalid_request", "image slot is invalid", {
        reason: "invalid_format",
        field: `content.embeddedImages.${index}.slot`,
      });
    }
    if (bindings.has(slot)) {
      throw capabilityError("invalid_request", "image slot is duplicated", {
        reason: "duplicate_value",
        field: "content.embeddedImages.slot",
      });
    }
    bindings.set(slot, {
      preparedImage: entry.preparedImage,
      ...(entry.altText === undefined
        ? {}
        : { altText: trimText(entry.altText, 4096) }),
    });
  }
  const referencedSlots = [
    ...value.matchAll(
      /\sdata-zotero-agents-image-slot\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
    ),
  ].map((match) => String(match[1] || match[2] || "").trim());
  const referenceCounts = new Map<string, number>();
  for (const slot of referencedSlots) {
    referenceCounts.set(slot, (referenceCounts.get(slot) || 0) + 1);
  }
  for (const slot of new Set([...bindings.keys(), ...referenceCounts.keys()])) {
    if (!bindings.has(slot) || referenceCounts.get(slot) !== 1) {
      throw capabilityError(
        "invalid_request",
        "note image slots and bindings do not match",
        { reason: "invalid_combination", field: "content.embeddedImages" },
      );
    }
  }
  return { format: input.format, value, bindings };
}

type NoteCreateDomainRequest = Omit<NoteCreateRequestDto, "operationId"> & {
  operationId?: string;
};

function resolveNoteCreateRequest(request: NoteCreateDomainRequest) {
  const requestKeys = Object.keys(request as object);
  const unexpectedRequestKey = requestKeys.find(
    (key) =>
      key !== "operationId" &&
      key !== "placement" &&
      key !== "content" &&
      key !== "initialTags",
  );
  if (unexpectedRequestKey) {
    throw capabilityError("invalid_request", "note create request is invalid", {
      reason: "invalid_schema",
      field: unexpectedRequestKey,
      operation: "notes.create",
    });
  }
  const placement = request.placement as unknown as Record<string, unknown>;
  if (!placement || typeof placement !== "object" || Array.isArray(placement)) {
    throw capabilityError("invalid_request", "note placement is invalid", {
      reason: "invalid_type",
      field: "placement",
      operation: "notes.create",
    });
  }
  const kind = placement.kind;
  const allowedPlacementKeys =
    kind === "top_level"
      ? new Set(["kind", "libraryId", "collectionRefs"])
      : kind === "child"
        ? new Set(["kind", "parentRef"])
        : null;
  const unexpectedPlacementKey = allowedPlacementKeys
    ? Object.keys(placement).find((key) => !allowedPlacementKeys.has(key))
    : undefined;
  if (!allowedPlacementKeys || unexpectedPlacementKey) {
    throw capabilityError("invalid_request", "note placement is invalid", {
      reason: "invalid_schema",
      field: unexpectedPlacementKey
        ? `placement.${unexpectedPlacementKey}`
        : "placement.kind",
      operation: "notes.create",
    });
  }

  let initialTags: string[] = [];
  if (request.initialTags !== undefined) {
    if (!Array.isArray(request.initialTags)) {
      throw capabilityError("invalid_request", "initialTags is invalid", {
        reason: "invalid_type",
        field: "initialTags",
        operation: "notes.create",
      });
    }
    if (request.initialTags.length > TAG_LIMIT_MAX) {
      throw capabilityError(
        "resource_limited",
        "initialTags exceeds the limit",
        {
          resource: "entries",
          limit: TAG_LIMIT_MAX,
          observed: request.initialTags.length,
        },
      );
    }
    initialTags = Array.from(
      new Set(
        request.initialTags.map((entry, index) => {
          if (typeof entry !== "string" || !entry.trim()) {
            throw capabilityError("invalid_request", "initialTags is invalid", {
              reason: "invalid_value",
              field: `initialTags.${index}`,
              operation: "notes.create",
            });
          }
          const tag = entry.trim();
          if (tag.length > TAG_TEXT_LIMIT) {
            throw capabilityError(
              "resource_limited",
              "initial tag exceeds the limit",
              {
                resource: "characters",
                limit: TAG_TEXT_LIMIT,
                observed: tag.length,
              },
            );
          }
          return tag;
        }),
      ),
    );
  }

  if (kind === "child") {
    const parentRef = canonicalItemRef(
      placement.parentRef as ZoteroHostItemRefInput,
    );
    const parent = requireItem(parentRef, "parent item");
    if (canonicalItemState(parent) !== "active") {
      throw capabilityError("invalid_ref", "parent item is not active", {
        kind: "item",
        reason: "wrong_kind",
      });
    }
    return {
      placement: { kind: "child" as const, parentRef },
      parent,
      libraryId: normalizeLibraryId(parent.libraryID),
      collections: [] as Zotero.Collection[],
      initialTags,
    };
  }

  if (
    placement.libraryId !== undefined &&
    (typeof placement.libraryId !== "number" ||
      !Number.isSafeInteger(placement.libraryId) ||
      placement.libraryId <= 0)
  ) {
    throw capabilityError("invalid_request", "note libraryId is invalid", {
      reason: "invalid_value",
      field: "placement.libraryId",
      operation: "notes.create",
    });
  }
  const libraryId =
    (placement.libraryId as number | undefined) ||
    normalizeLibraryId(undefined);
  if (
    placement.collectionRefs !== undefined &&
    !Array.isArray(placement.collectionRefs)
  ) {
    throw capabilityError("invalid_request", "collectionRefs is invalid", {
      reason: "invalid_type",
      field: "placement.collectionRefs",
      operation: "notes.create",
    });
  }
  const collectionRefs = Array.from(
    new Map(
      ((placement.collectionRefs as ZoteroHostCollectionRefInput[]) || []).map(
        (entry) => {
          const ref = canonicalCollectionRef(entry);
          return [`${ref.libraryId}\n${ref.key}`, ref] as const;
        },
      ),
    ).values(),
  );
  const collections = collectionRefs.map((ref) => {
    const collection = resolveCollection(ref);
    if (!collection) throw notFoundError("collection", ref);
    if (
      (collection as unknown as { deleted?: unknown }).deleted === true ||
      (collection as unknown as { isDeleted?: () => boolean }).isDeleted?.()
    ) {
      throw capabilityError("invalid_ref", "collection is not active", {
        kind: "collection",
        reason: "wrong_kind",
      });
    }
    if (normalizeLibraryId((collection as any).libraryID) !== libraryId) {
      throw capabilityError(
        "invalid_request",
        "note placement crosses libraries",
        {
          reason: "invalid_combination",
          operation: "notes.create",
        },
      );
    }
    return collection;
  });
  return {
    placement: {
      kind: "top_level" as const,
      libraryId,
      ...(collectionRefs.length ? { collectionRefs } : {}),
    },
    parent: null,
    libraryId,
    collections,
    initialTags,
  };
}

function bindNoteImageSlots(
  content: string,
  attachmentKeys: ReadonlyMap<string, string>,
) {
  return content.replace(
    /\sdata-zotero-agents-image-slot\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
    (_attribute, doubleQuoted: string, singleQuoted: string) => {
      const slot = String(doubleQuoted || singleQuoted || "").trim();
      const attachmentKey = attachmentKeys.get(slot);
      if (!attachmentKey) {
        throw capabilityError("invalid_request", "image slot is unbound", {
          reason: "invalid_combination",
          field: "content.embeddedImages",
        });
      }
      return ` data-attachment-key="${attachmentKey}" data-zotero-agents-managed-image="1"`;
    },
  );
}

function managedNoteImageKeys(content: string) {
  const keys = new Set<string>();
  for (const match of content.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\sdata-zotero-agents-managed-image\s*=\s*(?:"1"|'1')/i.test(tag)) {
      continue;
    }
    const key = tag.match(
      /\sdata-attachment-key\s*=\s*(?:"([^"]+)"|'([^']+)')/i,
    );
    const normalized = trimText(key?.[1] || key?.[2]);
    if (normalized) keys.add(normalized);
  }
  return keys;
}

function annotationsFromItem(item: Zotero.Item): ZoteroHostAnnotationDto[] {
  const annotations: ZoteroHostAnnotationDto[] = [];
  const pushAnnotation = (entry: unknown, parent?: Zotero.Item | null) => {
    if (!entry) {
      return;
    }
    annotations.push(serializeAnnotation(entry, parent));
  };
  const source = item as unknown as {
    getAnnotations?: () => unknown[];
    getAttachments?: () => unknown[];
  };
  try {
    for (const entry of source.getAnnotations?.() || []) {
      if (typeof entry === "number") {
        pushAnnotation(resolveZotero().Items?.get?.(entry), item);
      } else {
        pushAnnotation(entry, item);
      }
    }
  } catch {
    // Annotation APIs are runtime-dependent; return what can be read safely.
  }
  try {
    for (const attachmentId of source.getAttachments?.() || []) {
      const attachment = resolveZotero().Items?.get?.(attachmentId as number);
      const attachmentSource = attachment as unknown as {
        getAnnotations?: () => unknown[];
      };
      for (const entry of attachmentSource?.getAnnotations?.() || []) {
        if (typeof entry === "number") {
          pushAnnotation(resolveZotero().Items?.get?.(entry), attachment);
        } else {
          pushAnnotation(entry, attachment);
        }
      }
    }
  } catch {
    // Ignore partial annotation lookup failures.
  }
  return annotations.filter(
    (entry) => entry.text || entry.comment || entry.key,
  );
}

function exportAnnotationsMarkdown(annotations: ZoteroHostAnnotationDto[]) {
  if (annotations.length === 0) {
    return "";
  }
  return annotations
    .map((annotation, index) => {
      const heading = [
        `### Annotation ${index + 1}`,
        annotation.pageLabel ? `page ${annotation.pageLabel}` : "",
      ]
        .filter(Boolean)
        .join(" - ");
      const parts = [heading];
      if (annotation.text) {
        parts.push("", `> ${annotation.text.replace(/\n+/g, "\n> ")}`);
      }
      if (annotation.comment) {
        parts.push("", annotation.comment);
      }
      return parts.join("\n");
    })
    .join("\n\n");
}

function normalizePayloadType(value: unknown) {
  const payloadType = trimText(value, 120);
  if (!payloadType || !NOTE_PAYLOAD_TYPE_RE.test(payloadType)) {
    throw new Error(
      "payloadType must match [a-z0-9][a-z0-9._-]* and be non-empty",
    );
  }
  return payloadType;
}

function normalizePayloadFormat(value: unknown, payloadType: string) {
  const explicit = trimText(value, 40).toLowerCase();
  if (explicit === "json" || explicit === "markdown" || explicit === "text") {
    return explicit;
  }
  if (payloadType.endsWith("-markdown")) {
    return "markdown";
  }
  if (payloadType.endsWith("-json")) {
    return "json";
  }
  return "json";
}

function normalizeJsonSafePayload(value: unknown) {
  if (value === undefined) {
    throw new Error("payload is required");
  }
  assertJsonValue(value, "payload");
  const text = JSON.stringify(value);
  if (text.length > NOTE_PAYLOAD_MAX_BYTES) {
    throw new Error(`payload cannot exceed ${NOTE_PAYLOAD_MAX_BYTES} bytes`);
  }
  return { payload: value, text };
}

function base64ToBytes(value: string) {
  const buffer = (globalThis as { Buffer?: any }).Buffer;
  if (buffer) {
    return new Uint8Array(buffer.from(value, "base64"));
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function blobFromBytes(bytes: Uint8Array<ArrayBuffer>, mimeType: string) {
  const BlobCtor = (globalThis as { Blob?: typeof Blob }).Blob;
  if (!BlobCtor) {
    throw new Error("Blob constructor is unavailable");
  }
  return new BlobCtor([bytes], { type: mimeType });
}

function buildWorkbenchPayloadImageBytes(envelope: Record<string, unknown>) {
  const imageBytes = base64ToBytes(PAYLOAD_IMAGE_BASE64);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = buildWorkbenchPayloadPngBytes(imageBytes, envelope);
  } catch (error) {
    if (
      !String((error as Error)?.message || "").includes(
        "base PNG is missing IEND chunk",
      )
    ) {
      throw error;
    }
    bytes = buildWorkbenchPayloadPngBytes(
      base64ToBytes(PAYLOAD_IMAGE_FALLBACK_BASE64),
      envelope,
    );
  }
  if (bytes.length > NOTE_PAYLOAD_MAX_BYTES) {
    throw new Error(
      `embedded payload cannot exceed ${NOTE_PAYLOAD_MAX_BYTES} bytes`,
    );
  }
  return bytes;
}

function assertManagedPayloadImageBudget(args: {
  payload: LogicalNotePayloadDto;
  noteId?: unknown;
  noteKey?: unknown;
  parentId?: unknown;
}) {
  const envelope = buildWorkbenchPayloadEnvelope({
    noteId: args.noteId || null,
    noteKey: args.noteKey || "",
    parentId: args.parentId || null,
    noteKind: args.payload.noteKind,
    payloadType: args.payload.payloadType,
    schemaVersion: args.payload.schemaVersion,
    format: args.payload.format,
    value: args.payload.value,
  });
  try {
    buildWorkbenchPayloadImageBytes(envelope);
  } catch (error) {
    if (
      error instanceof ZoteroNotePayloadResourceLimitError ||
      /exceed(?:s|ed)/iu.test(error instanceof Error ? error.message : "")
    ) {
      throw capabilityError(
        "resource_limited",
        "managed note payload exceeds the Broker limit",
        {
          resource: "bytes",
          limit: NOTE_PAYLOAD_MAX_BYTES,
        },
      );
    }
    throw error;
  }
}

function stripPayloadAnchorForType(noteContent: unknown, payloadType: string) {
  const escaped = payloadType.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(noteContent || "").replace(
    new RegExp(
      `<img\\b(?=[^>]*\\bdata-zs-payload-anchor\\s*=\\s*(?:"${escaped}"|'${escaped}'|${escaped}))(?:[^>]*?)>`,
      "gi",
    ),
    "",
  );
}

function stripPayloadImageSlots(
  noteContent: unknown,
  payloadTypes: ReadonlySet<string>,
  declaredSlots: ReadonlySet<string>,
) {
  return String(noteContent || "").replace(/<img\b[^>]*>/giu, (tag) => {
    const payloadType = tag.match(
      /\bdata-zs-payload-anchor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu,
    );
    const slot = tag.match(
      /\bdata-zotero-agents-image-slot\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu,
    );
    const type = String(
      payloadType?.[1] || payloadType?.[2] || payloadType?.[3] || "",
    ).trim();
    const imageSlot = String(slot?.[1] || slot?.[2] || slot?.[3] || "").trim();
    if (
      !type ||
      !imageSlot ||
      !payloadTypes.has(type) ||
      (declaredSlots.size > 0 && !declaredSlots.has(`${type}\n${imageSlot}`))
    ) {
      return tag;
    }
    return tag.replace(
      /\sdata-zotero-agents-image-slot\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/iu,
      "",
    );
  });
}

function payloadImageSlotKeys(
  noteContent: unknown,
  payloadTypes: ReadonlySet<string>,
) {
  const keys = new Set<string>();
  for (const tag of String(noteContent || "").match(/<img\b[^>]*>/giu) || []) {
    const payloadTypeMatch = tag.match(
      /\bdata-zs-payload-anchor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu,
    );
    const slotMatch = tag.match(
      /\bdata-zotero-agents-image-slot\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu,
    );
    const payloadType = String(
      payloadTypeMatch?.[1] ||
        payloadTypeMatch?.[2] ||
        payloadTypeMatch?.[3] ||
        "",
    ).trim();
    const slot = String(
      slotMatch?.[1] || slotMatch?.[2] || slotMatch?.[3] || "",
    ).trim();
    if (payloadTypes.has(payloadType) && slot) {
      keys.add(`${payloadType}\n${slot}`);
    }
  }
  return keys;
}

function appendPayloadAnchor(
  noteContent: unknown,
  payloadType: string,
  attachmentKey: string,
) {
  const stripped = stripPayloadAnchorForType(noteContent, payloadType);
  const anchor = `<img data-attachment-key="${escapeAttribute(attachmentKey)}" data-zs-payload-anchor="${escapeAttribute(payloadType)}" alt="ZA" title="Zotero Agents artifact payload" width="32" height="32">`;
  const block = `<p data-zs-payload-anchor-container="1">${anchor}</p>`;
  if (/<\/div>\s*$/i.test(stripped)) {
    return stripped.replace(/<\/div>\s*$/i, `${block}</div>`);
  }
  return `${stripped}\n${block}`;
}

async function updateNoteContentDirect(
  note: Zotero.Item,
  content: string,
  options: {
    inNativeTransaction?: boolean;
    stagedPath?: string;
  } = {},
) {
  const target = note as unknown as {
    setNote?: (value: string) => void;
    save?: () => Promise<unknown>;
    saveTx?: () => Promise<unknown>;
  };
  target.setNote?.(content);
  if (options.inNativeTransaction) {
    if (typeof target.save !== "function") {
      throw new Error(
        "Zotero item save is unavailable inside a native transaction",
      );
    }
    await target.save();
  } else if (typeof target.saveTx === "function") {
    await target.saveTx();
  } else {
    await target.save?.();
  }
}

function normalizePaperText(value: unknown, limit = INGEST_FIELD_LIMIT) {
  return trimText(value, limit);
}

function normalizeIdentifier(value: unknown) {
  return normalizePaperText(value, 300)
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
}

function normalizePaperCreators(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error("paper.creators must be an array");
  }
  return value.slice(0, 50).map((creator, index) => {
    if (!creator || typeof creator !== "object" || Array.isArray(creator)) {
      throw new Error(`paper.creators[${index}] must be an object`);
    }
    const input = creator as ZoteroHostMetadataCreatorDto;
    const name = normalizePaperText(input.name, 300);
    const firstName = normalizePaperText(input.firstName, 150);
    const lastName = normalizePaperText(input.lastName, 150);
    const creatorType = normalizePaperText(input.creatorType, 80) || "author";
    if (name) {
      return { name, creatorType };
    }
    if (firstName || lastName) {
      return { firstName, lastName, creatorType };
    }
    throw new Error(
      `paper.creators[${index}] requires name or firstName/lastName`,
    );
  });
}

function normalizePaperFields(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("paper.fields must be an object");
  }
  const fields: Record<string, string | number | boolean> = {};
  for (const [field, raw] of Object.entries(value)) {
    const key = String(field || "").trim();
    if (!key || raw === null || raw === undefined || raw === "") {
      continue;
    }
    if (!["string", "number", "boolean"].includes(typeof raw)) {
      throw new Error(`paper.fields.${key} must be a scalar value`);
    }
    fields[key] = typeof raw === "string" ? normalizePaperText(raw, 4000) : raw;
  }
  return fields;
}

function normalizeLiteratureIngestPaper(input: LiteratureIngestPaperDto) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("paper must be an object");
  }
  const itemType = normalizePaperText(input.itemType, 100);
  if (!itemType) {
    throw new Error("paper.itemType is required");
  }
  const fields = normalizePaperFields(input.fields);
  const creators = normalizePaperCreators(input.creators);
  if (
    !input.identifiers ||
    typeof input.identifiers !== "object" ||
    Array.isArray(input.identifiers)
  ) {
    throw new Error("paper.identifiers must be an object");
  }
  const identifierDoi = normalizeIdentifier(input.identifiers.doi);
  const fieldDoi = normalizeIdentifier(fields.DOI);
  if (
    identifierDoi &&
    fieldDoi &&
    normalizedComparable(identifierDoi) !== normalizedComparable(fieldDoi)
  ) {
    throw new Error("paper DOI representations conflict");
  }
  const doi = identifierDoi || fieldDoi;
  const arxiv = normalizeIdentifier(input.identifiers.arxiv);
  const pmid = normalizeIdentifier(input.identifiers.pmid);
  const isbn = normalizeIdentifier(input.identifiers.isbn || fields.ISBN);
  const supportsNativeDoi = Boolean(
    doi && itemTypeSupportsField(itemType, "DOI"),
  );
  if (supportsNativeDoi) {
    fields.DOI = doi;
  } else {
    delete fields.DOI;
  }
  const title = normalizePaperText(fields.title, 500);
  if (!title && !doi && !arxiv && !pmid && !isbn) {
    throw new Error("paper requires title or identifier");
  }
  const landingUrl = normalizePaperText(input.landingUrl, 1000);
  const existingExtra = normalizePaperText(fields.extra, 4000);
  const existingLines = existingExtra
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const doiExtraPattern = /^DOI:\s*(.+)$/i;
  if (doi) {
    for (const line of existingLines) {
      const extraDoi = line.match(doiExtraPattern)?.[1];
      if (
        extraDoi &&
        normalizedComparable(extraDoi) !== normalizedComparable(doi)
      ) {
        throw new Error("paper DOI representations conflict");
      }
    }
  }
  const retainedExtraLines = doi
    ? existingLines.filter((line) => !doiExtraPattern.test(line))
    : existingLines;
  const extraIdentifiers = [
    doi && !supportsNativeDoi ? `DOI: ${doi}` : "",
    isbn && !fields.ISBN ? `ISBN: ${isbn}` : "",
    arxiv ? `arXiv: ${arxiv}` : "",
    pmid ? `PMID: ${pmid}` : "",
  ].filter(Boolean);
  if (doi || extraIdentifiers.length > 0) {
    const seen = new Set(retainedExtraLines.map((line) => line.toLowerCase()));
    fields.extra = [
      ...retainedExtraLines,
      ...extraIdentifiers.filter((line) => {
        const key = line.toLowerCase();
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      }),
    ].join("\n");
    if (!fields.extra) {
      delete fields.extra;
    }
  }
  return {
    itemType,
    fields,
    creators,
    title,
    doi,
    arxiv,
    pmid,
    isbn,
    landingUrl,
    pdfUrl: normalizePaperText(input.pdfUrl, 1000),
    attachLandingUrlOnMissingPdf: input.attachLandingUrlOnMissingPdf === true,
  };
}

function normalizedComparable(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "")
    .replace(/^doi:\s*/, "")
    .replace(/\s+/g, " ");
}

function itemMatchesIngestPaper(
  item: Zotero.Item,
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
) {
  const doi = normalizedComparable(readField(item, "DOI", 500));
  const isbn = normalizedComparable(readField(item, "ISBN", 500));
  const title = normalizedComparable(getItemTitle(item));
  const url = normalizedComparable(readField(item, "url", 1000));
  const extra = normalizedComparable(readField(item, "extra", 2000));
  if (paper.doi && doi && doi === normalizedComparable(paper.doi)) {
    return true;
  }
  if (paper.isbn && isbn && isbn === normalizedComparable(paper.isbn)) {
    return true;
  }
  if (paper.arxiv && extra.includes(normalizedComparable(paper.arxiv))) {
    return true;
  }
  if (paper.pmid && extra.includes(normalizedComparable(paper.pmid))) {
    return true;
  }
  if (
    paper.landingUrl &&
    url &&
    url === normalizedComparable(paper.landingUrl)
  ) {
    return true;
  }
  return (
    !!paper.title && !!title && title === normalizedComparable(paper.title)
  );
}

function setItemFieldIfPresent(
  item: Zotero.Item,
  field: string,
  value: string | number | boolean | null | undefined,
) {
  const normalized =
    typeof value === "string" ? normalizePaperText(value, 4000) : value;
  if (normalized === undefined || normalized === null || normalized === "") {
    return;
  }
  item.setField(field as any, normalized as any);
}

function setItemCreators(
  item: Zotero.Item,
  creators: ZoteroHostMetadataCreatorDto[],
) {
  if (!creators.length) {
    return;
  }
  const target = item as unknown as {
    setCreators?: (creators: ZoteroHostMetadataCreatorDto[]) => void;
  };
  target.setCreators?.(creators);
}

async function createMetadataPaperItem(
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  libraryID: number,
) {
  const item = new Zotero.Item(paper.itemType as any);
  (item as any).libraryID = libraryID;
  for (const [field, value] of Object.entries(paper.fields)) {
    setItemFieldIfPresent(item, field, value);
  }
  setItemCreators(item, paper.creators);
  await item.save();
  return item;
}

function attachmentExecutionFailure(
  status: "failed" | "unknown" | "repair_required",
  ref: ReturnType<typeof canonicalItemRef>,
  message: string,
) {
  const phase = status === "repair_required" ? "cleanup" : "commit";
  const recovery =
    status === "repair_required"
      ? "manual_repair"
      : status === "failed"
        ? "retry_same_operation"
        : "reconcile";
  return new MutationAuthorityExecutionError(
    status,
    "execution_failed",
    phase,
    recovery,
    { phase, recovery },
    message,
    [{ kind: "item", ref }],
    status === "repair_required" ? [{ kind: "item", ref }] : [],
  );
}

function optionalEnrichmentFailure(
  item: Zotero.Item,
  code: string,
  fallbackMessage: string,
  error: unknown,
) {
  const status =
    error instanceof MutationAuthorityExecutionError
      ? error.status
      : nativeMutations.attachmentFailureStatus(error);
  if (status === "unknown" || status === "repair_required") {
    if (error instanceof MutationAuthorityExecutionError) throw error;
    throw attachmentExecutionFailure(
      status,
      canonicalItemRef(item),
      error instanceof Error ? error.message : fallbackMessage,
    );
  }
  return {
    status: "failed" as const,
    attachment: undefined,
    error: {
      code,
      message: error instanceof Error ? error.message : fallbackMessage,
    },
  };
}

function storedUrlFallbackFilename(contentType: string | undefined) {
  switch (
    String(contentType || "")
      .trim()
      .toLowerCase()
  ) {
    case "application/pdf":
      return "download.pdf";
    case "text/html":
      return "download.html";
    case "text/plain":
      return "download.txt";
    case "application/json":
      return "download.json";
    case "text/markdown":
      return "download.md";
    default:
      return "download";
  }
}

async function importDownloadedStoredUrlAttachment(args: {
  url: string;
  fallbackFilename: string;
  referrer?: string;
  parent: Zotero.Item | null;
  libraryId: number;
  metadata?: StoredAttachmentMetadata;
  control?: WorkflowCallControl;
  beforeEffect?: CanonicalMutationEffectGuard;
  beforeFirstEffect?: () => Promise<void>;
  writtenEntities?: readonly MutationEntityRef[];
}): Promise<Zotero.Item> {
  const downloaded =
    await nativeMutations.attachments.downloadStoredUrlToManagedStaging({
      url: args.url,
      referrer: args.referrer,
      fallbackFilename: args.fallbackFilename,
    });
  const files = createRuntimeBoundZoteroHostPreparedFiles();
  let downloadedCleanupAttempted = false;
  const cleanupDownloaded = async () => {
    if (downloadedCleanupAttempted) return;
    downloadedCleanupAttempted = true;
    await downloaded.cleanup();
  };
  const cleanupAll = async () => {
    let cleanupError: unknown;
    try {
      await cleanupDownloaded();
    } catch (error) {
      cleanupError = error;
    }
    try {
      await files.dispose();
    } catch (error) {
      if (cleanupError === undefined) cleanupError = error;
    }
    if (cleanupError !== undefined) throw cleanupError;
  };
  return withPreparedFileCleanup(cleanupAll, async () => {
    const prepared = await files.prepareStoredAttachment({
      path: downloaded.path,
      targetFilename: args.fallbackFilename,
    });
    await cleanupDownloaded();
    const resolved = await files.resolveStoredAttachment(prepared);
    await args.beforeFirstEffect?.();
    return nativeMutations.attachments.importStoredAttachment({
      prepared: resolved,
      parent: args.parent,
      libraryId: args.libraryId,
      metadata: {
        ...args.metadata,
        originalUrl: args.metadata?.originalUrl || args.url,
      },
      admit: (work, phase = "effect") =>
        withZoteroHostSlice(args.control, async () => {
          await args.beforeEffect?.(phase);
          return work();
        }),
      afterImport: () =>
        args.beforeEffect?.markWritten(args.writtenEntities || []),
      afterMetadataSave: () =>
        args.beforeEffect?.markWritten(args.writtenEntities || []),
    });
  });
}

async function attachPdfBestEffort(
  item: Zotero.Item,
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  beforeFirstEffect?: () => Promise<void>,
) {
  if (!paper.pdfUrl) {
    return {
      status: "skipped" as const,
      attachment: undefined,
      error: undefined,
    };
  }
  try {
    const attachment = await importDownloadedStoredUrlAttachment({
      url: paper.pdfUrl,
      fallbackFilename: "full-text.pdf",
      referrer: paper.landingUrl || undefined,
      parent: item,
      libraryId: normalizeLibraryId((item as any).libraryID),
      metadata: {
        title: paper.title ? `${paper.title} PDF` : "Full Text PDF",
        contentType: "application/pdf",
        originalUrl: paper.pdfUrl,
      },
      control,
      beforeEffect,
      beforeFirstEffect,
      writtenEntities: [{ kind: "item", ref: canonicalItemRef(item) }],
    });
    return {
      status: "attached" as const,
      attachment: await withZoteroHostSlice(control, async () => {
        await beforeEffect?.("read");
        return serializeAttachment(attachment);
      }),
      error: undefined,
    };
  } catch (error) {
    return optionalEnrichmentFailure(
      item,
      "pdf_attachment_failed",
      "PDF attachment import failed",
      error,
    );
  }
}

function isPdfAttachment(item: Zotero.Item) {
  const contentType =
    readField(item, "contentType", 200).toLowerCase() ||
    String(
      (item as unknown as { attachmentContentType?: unknown })
        .attachmentContentType || "",
    )
      .trim()
      .toLowerCase();
  if (contentType === "application/pdf") {
    return true;
  }
  const title = getItemTitle(item).toLowerCase();
  if (title.endsWith(".pdf")) {
    return true;
  }
  const path = String((item as unknown as { path?: unknown }).path || "")
    .trim()
    .toLowerCase();
  return path.endsWith(".pdf");
}

function itemHasPdfAttachment(item: Zotero.Item) {
  const attachmentIds = item.getAttachments?.();
  if (!Array.isArray(attachmentIds)) {
    throw new Error("PDF attachment membership is unavailable");
  }
  for (const id of attachmentIds) {
    const attachment = resolveZotero().Items.get(id as number);
    if (!attachment) {
      throw new Error("PDF attachment membership could not be resolved");
    }
    if (isPdfAttachment(attachment)) {
      return true;
    }
  }
  return false;
}

async function attachLandingUrlWhenMissingPdf(
  item: Zotero.Item,
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  hasPdfAttachment: boolean,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  beforeFirstEffect?: () => Promise<void>,
) {
  if (!paper.attachLandingUrlOnMissingPdf) {
    return {
      status: undefined,
      attachment: undefined,
      error: undefined,
    };
  }
  if (hasPdfAttachment || !paper.landingUrl) {
    return {
      status: "skipped" as const,
      attachment: undefined,
      error: undefined,
    };
  }
  try {
    await beforeFirstEffect?.();
    const attachment =
      await nativeMutations.attachments.createLinkedUrlAttachment({
        parent: item,
        libraryId: normalizeLibraryId((item as any).libraryID),
        url: paper.landingUrl,
        title: paper.title
          ? `${paper.title} Landing Page`
          : "Literature Landing Page",
        contentType: "text/html",
        admit: (work, phase = "effect") =>
          withZoteroHostSlice(control, async () => {
            await beforeEffect?.(phase);
            return work();
          }),
      });
    beforeEffect?.markWritten([{ kind: "item", ref: canonicalItemRef(item) }]);
    return {
      status: "attached" as const,
      attachment: await withZoteroHostSlice(control, async () => {
        await beforeEffect?.("read");
        return serializeAttachment(attachment);
      }),
      error: undefined,
    };
  } catch (error) {
    return optionalEnrichmentFailure(
      item,
      "landing_url_attachment_failed",
      "Landing-page attachment failed",
      error,
    );
  }
}

type CanonicalLiteratureIngestPrepared = Readonly<{
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>;
  libraryId: number;
  collectionRef: ZoteroHostCollectionRefInput | null;
  existing: Readonly<{
    ref: ZoteroHostItemRefInput;
    version: ReturnType<typeof canonicalItemVersion>;
  }> | null;
  observations: MutationEntityObservationDto[];
}>;

function normalizeCanonicalLiteratureIngestPaper(
  paper: LiteratureIngestPaperDto,
) {
  return normalizeLiteratureIngestPaper(paper);
}

async function findCanonicalIngestIdentityMatch(
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  libraryId: number,
  control: WorkflowCallControl = {},
) {
  const query = await buildCanonicalIngestIdentityQuery(
    paper,
    libraryId,
    control,
  );
  return withZoteroHostSlice(control, () =>
    findCanonicalIngestIdentityMatchInHost(paper, libraryId, query),
  );
}

type CanonicalIngestIdentityQuery = Readonly<{
  sql: string;
  params: unknown[];
}>;

async function buildCanonicalIngestIdentityQuery(
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  libraryId: number,
  control: WorkflowCallControl = {},
) {
  const Search = await withZoteroHostSlice(
    control,
    () =>
      (
        resolveZotero() as unknown as {
          Search?: new () => {
            libraryID?: number;
            addCondition?: (
              field: string,
              operator: string,
              value: string,
            ) => void;
            getSQL?: () => Promise<unknown>;
            getSQLParams?: () => Promise<unknown>;
          };
        }
      ).Search,
  );
  if (typeof Search !== "function") {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "read",
      "retry_same_operation",
      { reason: "capability", kind: "item" },
      "bounded Zotero identity search is unavailable",
    );
  }
  const candidates = [
    paper.doi ? ["DOI", "is", paper.doi] : null,
    paper.isbn ? ["ISBN", "is", paper.isbn] : null,
    paper.landingUrl ? ["url", "is", paper.landingUrl] : null,
    paper.arxiv ? ["extra", "contains", paper.arxiv] : null,
    paper.pmid ? ["extra", "contains", paper.pmid] : null,
    paper.title ? ["title", "is", paper.title] : null,
  ].filter((entry): entry is [string, string, string] => Boolean(entry));
  const queries: string[] = [];
  const params: unknown[] = [];
  for (const [field, operator, value] of candidates) {
    const compiled = await withZoteroHostSlice(control, async () => {
      const search = new Search();
      if (
        typeof search.addCondition !== "function" ||
        typeof search.getSQL !== "function" ||
        typeof search.getSQLParams !== "function"
      ) {
        throw new MutationAuthorityExecutionError(
          "failed",
          "unavailable",
          "read",
          "retry_same_operation",
          { reason: "capability", kind: "item" },
          "bounded Zotero identity search is unavailable",
        );
      }
      search.libraryID = libraryId;
      search.addCondition(field, operator, value);
      return {
        sql: await search.getSQL(),
        params: await search.getSQLParams(),
      };
    });
    if (
      typeof compiled.sql !== "string" ||
      !compiled.sql.trim() ||
      (compiled.params !== false && !Array.isArray(compiled.params))
    ) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "execution_failed",
        "read",
        "retry_same_operation",
        { phase: "read", recovery: "retry_same_operation" },
        "bounded Zotero identity search returned an invalid query",
      );
    }
    queries.push(compiled.sql);
    if (Array.isArray(compiled.params)) params.push(...compiled.params);
  }
  return {
    sql: `SELECT itemID FROM (${queries.join(" UNION ")}) LIMIT ?`,
    params: [...params, 26],
  } satisfies CanonicalIngestIdentityQuery;
}

async function findCanonicalIngestIdentityMatchInHost(
  paper: ReturnType<typeof normalizeLiteratureIngestPaper>,
  libraryId: number,
  query: CanonicalIngestIdentityQuery,
) {
  const zotero = resolveZotero() as unknown as {
    DB?: {
      columnQueryAsync?: (
        sql: string,
        params: unknown[],
        options?: { noCache?: boolean },
      ) => Promise<unknown>;
    };
    Items: typeof Zotero.Items & {
      getAsync?: (ids: number[]) => Promise<Zotero.Item[]>;
    };
  };
  const columnQueryAsync = zotero.DB?.columnQueryAsync;
  if (typeof columnQueryAsync !== "function") {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "read",
      "retry_same_operation",
      { reason: "capability", kind: "item" },
      "bounded Zotero identity query is unavailable",
    );
  }
  const ids = await columnQueryAsync.call(zotero.DB, query.sql, query.params, {
    noCache: true,
  });
  if (!Array.isArray(ids)) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "read",
      "retry_same_operation",
      { phase: "read", recovery: "retry_same_operation" },
      "bounded Zotero identity search returned an invalid result",
    );
  }
  if (ids.length > 25) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "resource_limited",
      "read",
      "refresh_and_retry_new_operation",
      { resource: "items", limit: 25, observed: ids.length },
      "bounded Zotero identity search returned too many candidates",
    );
  }
  if (typeof zotero.Items.getAsync !== "function") {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "read",
      "retry_same_operation",
      { reason: "capability", kind: "item" },
      "bounded Zotero identity hydration is unavailable",
    );
  }
  const items = await zotero.Items.getAsync(ids.map(Number));
  if (
    !Array.isArray(items) ||
    items.length !== ids.length ||
    ids.some((id) => !items.some((item) => Number(item.id) === Number(id)))
  ) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "read",
      "retry_same_operation",
      { phase: "read", recovery: "retry_same_operation" },
      "bounded Zotero identity hydration was incomplete",
    );
  }
  const matches = new Map<
    string,
    NonNullable<CanonicalLiteratureIngestPrepared["existing"]>
  >();
  for (const item of items) {
    if (
      normalizeLibraryId(item.libraryID) === libraryId &&
      !item.isNote?.() &&
      !item.isAttachment?.() &&
      !(item as { isAnnotation?: () => boolean }).isAnnotation?.() &&
      !(item as { deleted?: unknown }).deleted &&
      itemMatchesIngestPaper(item, paper)
    ) {
      const match = {
        ref: canonicalItemRef(item),
        version: canonicalItemVersion(item),
      };
      matches.set(`${match.ref.libraryId}:${match.ref.key}`, match);
    }
  }
  if (matches.size > 1) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "conflict",
      "read",
      "refresh_and_retry_new_operation",
      { reason: "ambiguous_state", kind: "item" },
      "literature identity resolves to multiple items",
    );
  }
  return matches.values().next().value;
}

async function prepareCanonicalLiteratureIngest(
  request: Pick<
    LiteratureIngestRequestDto,
    "libraryId" | "collectionRef" | "paper"
  >,
  control: WorkflowCallControl = {},
): Promise<CanonicalLiteratureIngestPrepared> {
  const collectionRef = request.collectionRef
    ? canonicalCollectionRef(request.collectionRef)
    : null;
  const collectionFacts = await withZoteroHostSlice(control, () => {
    if (!collectionRef)
      return {
        version: null,
        libraryId: normalizeLibraryId(request.libraryId),
      };
    const collection = resolveCollection(collectionRef);
    if (!collection) throw notFoundError("collection", collectionRef);
    const libraryId = normalizeLibraryId(collection.libraryID);
    if (request.libraryId !== undefined && request.libraryId !== libraryId) {
      throw capabilityError(
        "invalid_request",
        "libraryId conflicts with collection",
        {
          reason: "invalid_value",
          field: "libraryId",
          operation: "literature.ingest",
        },
      );
    }
    return {
      version: canonicalCollectionVersion(collection),
      libraryId,
    };
  });
  let paper: ReturnType<typeof normalizeLiteratureIngestPaper>;
  try {
    paper = normalizeCanonicalLiteratureIngestPaper(request.paper);
  } catch (error) {
    if (error instanceof MutationAuthorityExecutionError) throw error;
    throw new MutationAuthorityExecutionError(
      "failed",
      "invalid_request",
      "validation",
      "refresh_and_retry_new_operation",
      { reason: "invalid_schema", operation: "literature.ingest" },
      error instanceof Error
        ? error.message
        : "literature ingest request is invalid",
    );
  }
  const existing = await findCanonicalIngestIdentityMatch(
    paper,
    collectionFacts.libraryId,
    control,
  );
  return {
    paper,
    libraryId: collectionFacts.libraryId,
    collectionRef,
    existing: existing || null,
    observations: [
      ...(collectionRef && collectionFacts.version
        ? [
            {
              entity: { kind: "collection" as const, ref: collectionRef },
              version: collectionFacts.version,
            },
          ]
        : []),
      ...(existing
        ? [
            {
              entity: { kind: "item" as const, ref: existing.ref },
              version: existing.version,
            },
          ]
        : []),
    ],
  };
}

async function revalidateCanonicalLiteratureIngest(
  prepared: CanonicalLiteratureIngestPrepared,
  request: Pick<
    LiteratureIngestRequestDto,
    "libraryId" | "collectionRef" | "paper"
  >,
  control: WorkflowCallControl = {},
) {
  const current = await prepareCanonicalLiteratureIngest(request, control);
  if (
    current.libraryId !== prepared.libraryId ||
    hashSynthesisContractCanonicalJson(current.observations) !==
      hashSynthesisContractCanonicalJson(prepared.observations) ||
    hashSynthesisContractCanonicalJson(current.paper) !==
      hashSynthesisContractCanonicalJson(prepared.paper)
  ) {
    throw preparedMutationStaleError();
  }
}

async function executeCanonicalLiteratureIngest(
  request: LiteratureIngestRequestDto,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  trustedPrepared?: CanonicalLiteratureIngestPrepared,
  beforeEffect?: CanonicalMutationEffectGuard,
  semanticInput?: JsonValue,
): Promise<MutationExecutionResult<LiteratureIngestResultDto>> {
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: request.operation,
    });
  }
  let prepared = trustedPrepared;
  try {
    return await executeReservedMutation<LiteratureIngestResultDto>({
      scope,
      operationId,
      operation: request.operation,
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        if (!prepared) {
          prepared = await prepareCanonicalLiteratureIngest(request, control);
        }
      },
      async execute() {
        if (!prepared) throw preparedMutationStaleError();
        let firstEffectChecked = false;
        const beforeFirstEffect = async () => {
          if (firstEffectChecked) return;
          if (beforeEffect) await beforeEffect("read");
          else
            await revalidateCanonicalLiteratureIngest(
              prepared!,
              request,
              control,
            );
          firstEffectChecked = true;
        };
        const collection = await withZoteroHostSlice(control, () => {
          if (!prepared!.collectionRef) return null;
          const value = resolveCollection(prepared!.collectionRef);
          if (!value)
            throw notFoundError("collection", prepared!.collectionRef);
          return value;
        });
        let item: Zotero.Item;
        let created = false;
        let membershipAdded = false;
        let before: ReturnType<typeof canonicalItemVersion> | null = null;
        try {
          await beforeFirstEffect();
          const identityQuery = await buildCanonicalIngestIdentityQuery(
            prepared.paper,
            prepared.libraryId,
            control,
          );
          await withZoteroHostSlice(control, async () => {
            const db = (
              resolveZotero() as unknown as {
                DB?: {
                  executeTransaction?: <T>(run: () => Promise<T>) => Promise<T>;
                };
              }
            ).DB;
            if (typeof db?.executeTransaction !== "function") {
              throw new MutationAuthorityExecutionError(
                "failed",
                "unavailable",
                "read",
                "retry_same_operation",
                { reason: "capability", kind: "item" },
                "Zotero transaction support is unavailable",
              );
            }
            const finalIdentity = await db.executeTransaction(async () => {
              const current = await findCanonicalIngestIdentityMatchInHost(
                prepared!.paper,
                prepared!.libraryId,
                identityQuery,
              );
              if (
                hashSynthesisContractCanonicalJson(current || null) !==
                hashSynthesisContractCanonicalJson(prepared!.existing || null)
              ) {
                throw preparedMutationStaleError();
              }
              if (current) {
                return {
                  item: requireItem(current.ref, "existing literature item"),
                  created: false,
                };
              }
              await beforeEffect?.("effect");
              return {
                item: await createMetadataPaperItem(
                  prepared!.paper,
                  prepared!.libraryId,
                ),
                created: true,
              };
            });
            item = finalIdentity.item;
            created = finalIdentity.created;
            before = prepared!.existing?.version || null;
            if (created) {
              beforeEffect?.markWritten([
                { kind: "item", ref: canonicalItemRef(item) },
              ]);
            }
          });
          if (collection) {
            const collectionId = Number((collection as { id?: unknown }).id);
            const isMember = await withZoteroHostSlice(control, () =>
              item.getCollections().includes(collectionId),
            );
            if (!isMember) {
              await beforeFirstEffect();
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                await brokerMutationPrimitives.collection.add(item, collection);
                beforeEffect?.markWritten([
                  { kind: "item", ref: canonicalItemRef(item) },
                  { kind: "collection", ref: prepared!.collectionRef! },
                ]);
              });
              membershipAdded = true;
            }
            const confirmed = await withZoteroHostSlice(control, () =>
              item.getCollections().includes(collectionId),
            );
            if (!confirmed)
              throw new Error(
                "required collection membership was not confirmed",
              );
          }
        } catch (primary) {
          if (
            primary instanceof MutationAuthorityExecutionError &&
            !created &&
            !membershipAdded
          ) {
            throw primary;
          }
          const residualRefs: MutationEntityRef[] = [];
          if (membershipAdded && !created && collection) {
            try {
              await withZoteroHostSlice(control, () =>
                brokerMutationPrimitives.collection.remove(item!, collection),
              );
            } catch {
              residualRefs.push({ kind: "item", ref: canonicalItemRef(item!) });
            }
          }
          if (created) {
            try {
              await withZoteroHostSlice(control, () =>
                brokerMutationPrimitives.item.remove(item!),
              );
            } catch {
              residualRefs.push({ kind: "item", ref: canonicalItemRef(item!) });
            }
          }
          throw new MutationAuthorityExecutionError(
            residualRefs.length ? "repair_required" : "failed",
            "execution_failed",
            residualRefs.length ? "compensation" : "commit",
            residualRefs.length ? "manual_repair" : "retry_same_operation",
            {
              phase: residualRefs.length ? "cleanup" : "commit",
              recovery: residualRefs.length
                ? "manual_repair"
                : "retry_same_operation",
              residualCount: residualRefs.length,
            },
            primary instanceof Error
              ? primary.message
              : "literature core ingest failed",
            [],
            residualRefs,
          );
        }
        try {
          const enrichment: LiteratureIngestEnrichmentOutcomeDto[] = [];
          const pdf = await attachPdfBestEffort(
            item!,
            prepared!.paper,
            control,
            beforeEffect,
            beforeFirstEffect,
          );
          enrichment.push(
            pdf.status === "attached"
              ? { kind: "pdf", outcome: "attached" }
              : pdf.status === "failed"
                ? {
                    kind: "pdf",
                    outcome: "failed",
                    code: pdf.error?.code || "attachment_failed",
                  }
                : { kind: "pdf", outcome: "skipped" },
          );
          const hasPdf = await withZoteroHostSlice(control, () =>
            itemHasPdfAttachment(item!),
          );
          const landing = await attachLandingUrlWhenMissingPdf(
            item!,
            prepared!.paper,
            hasPdf,
            control,
            beforeEffect,
            beforeFirstEffect,
          );
          if (landing.status) {
            enrichment.push(
              landing.status === "attached"
                ? { kind: "landing", outcome: "attached" }
                : landing.status === "failed"
                  ? {
                      kind: "landing",
                      outcome: "failed",
                      code: landing.error?.code || "landing_attachment_failed",
                    }
                  : { kind: "landing", outcome: "skipped" },
            );
          }
          await beforeFirstEffect();
          return await withZoteroHostSlice(control, () => {
            const finalItem = requireItem(
              canonicalItemRef(item!),
              "ingested literature item",
            );
            const after = canonicalItemVersion(finalItem);
            return {
              outcome:
                created || membershipAdded
                  ? ("committed" as const)
                  : ("unchanged" as const),
              changes: [
                {
                  entity: {
                    kind: "item" as const,
                    ref: canonicalItemRef(finalItem),
                  },
                  effect: created
                    ? ("created" as const)
                    : membershipAdded
                      ? ("updated" as const)
                      : ("unchanged" as const),
                  before: created ? null : before,
                  after,
                },
              ],
              result: {
                item: canonicalMutationItemResult(finalItem),
                collectionRef: prepared!.collectionRef,
                itemOutcome: created
                  ? ("created" as const)
                  : ("existing" as const),
                collectionOutcome: !prepared!.collectionRef
                  ? ("not_requested" as const)
                  : membershipAdded
                    ? ("added" as const)
                    : ("already_present" as const),
                enrichment,
              },
            };
          });
        } catch (error) {
          if (error instanceof MutationAuthorityExecutionError) throw error;
          throw new MutationAuthorityExecutionError(
            "unknown",
            "execution_failed",
            "verification",
            "reconcile",
            { phase: "verification", recovery: "reconcile" },
            "Literature ingest completed its required effects but verification failed",
            [{ kind: "item", ref: canonicalItemRef(item!) }],
          );
        }
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError)
      throw mutationAdmissionError(error);
    throw error;
  }
}

function logicalPayloadHashFromBlock(block: ZoteroNotePayloadBlock) {
  if (!block.logicalSchemaVersion) return "";
  return canonicalLogicalNotePayloadHash({
    payloadType: block.payloadType,
    noteKind: block.noteKind,
    schemaVersion: block.logicalSchemaVersion,
    format: block.format,
    value:
      block.format === "markdown"
        ? (block.markdown ?? block.payload)
        : block.payload,
  });
}

function migrationPayloadSourceFacts(
  blocks: ReadonlyArray<ZoteroNotePayloadBlock>,
) {
  return hashSynthesisContractCanonicalJson({
    blocks: blocks
      .map((block) => ({
        payloadType: block.payloadType,
        noteKind: block.noteKind,
        source: block.source,
        sourceStorage: block.sourceStorage,
        payloadStorageVersion: block.payloadStorageVersion,
        payloadHash: block.payloadHash,
        logicalPayloadHash: logicalPayloadHashFromBlock(block),
        attachmentKey: block.attachmentKey,
        attachmentId: block.attachmentId,
        encodedValueHash: hashSynthesisContractCanonicalJson(
          block.encodedValue,
        ),
        errors: block.errors,
      }))
      .sort((left, right) =>
        JSON.stringify(left).localeCompare(JSON.stringify(right)),
      ),
  });
}

function semanticPayloadHashFromBlock(block: ZoteroNotePayloadBlock) {
  return (
    managedNotePayloadSemanticHash(block.noteKind as ManagedNoteKind, block) ||
    ""
  );
}

function semanticPayloadHashFromPayload(payload: LogicalNotePayloadDto) {
  return (
    managedNotePayloadSemanticHash(payload.noteKind as ManagedNoteKind, {
      payloadType: payload.payloadType,
      noteKind: payload.noteKind,
      version: payload.schemaVersion,
      logicalSchemaVersion: payload.schemaVersion,
      encoding: "embedded-image-attachment",
      encodedValue: "",
      estimatedSize: 0,
      format: payload.format,
      payload: payload.value,
    }) || ""
  );
}

function stripInlinePayloadForType(noteContent: unknown, payloadType: string) {
  const escaped = payloadType.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(noteContent || "").replace(
    new RegExp(
      `<span\\b(?=[^>]*\\bdata-zs-payload\\s*=\\s*(?:"${escaped}"|'${escaped}'|${escaped}))(?:[^>]*?)><\\/span>`,
      "giu",
    ),
    "",
  );
}

async function upsertNotePayloadAttachment(
  note: Zotero.Item,
  payload: LogicalNotePayloadDto,
  previous: ZoteroNotePayloadBlock[],
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  options: {
    inNativeTransaction?: boolean;
    stagedFile?: PreparedNativeAttachmentFile;
    /** Migration keeps the source attachment until the replacement is verified. */
    deferMigrationAttachmentCleanup?: boolean;
  } = {},
) {
  const native = <T>(run: () => Promise<T> | T) =>
    options.inNativeTransaction
      ? Promise.resolve().then(run)
      : withZoteroHostSlice(control, run);
  let previousBlock = previous[0];
  if (previous.length > 1) {
    const embedded = previous.filter(
      (block) =>
        block.source === "embedded-image-attachment" &&
        block.payloadStorageVersion === 2,
    );
    const inline = previous.filter(
      (block) => block.source === "html-payload-block",
    );
    const embeddedKeys = new Set(
      embedded.map((block) => trimText(block.attachmentKey)).filter(Boolean),
    );
    const requestedSemanticHash = semanticPayloadHashFromPayload(payload);
    const inlineMatchesRequested = inline.some(
      (block) =>
        semanticPayloadHashFromBlock(block) === requestedSemanticHash &&
        requestedSemanticHash !== "",
    );
    // A content update writes the new inline payload before the old v2
    // attachment is replaced. Treat that pair as a pending replacement when
    // the inline view is exactly the requested semantic value. Two embedded
    // attachments, or an unrelated inline value, remain a conflict.
    if (
      embeddedKeys.size > 1 ||
      inline.length > 1 ||
      (!inlineMatchesRequested && embedded.length > 0)
    ) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "conflict",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "ambiguous_state", kind: "note" },
        "note payload is ambiguous",
      );
    }
    previousBlock = embedded[0] || inline[0] || previous[0];
  }
  const requestedHash = canonicalLogicalNotePayloadHash(payload);
  if (
    previousBlock &&
    logicalPayloadHashFromBlock(previousBlock) === requestedHash
  ) {
    const contentUpdated = await native(async () => {
      const content = String(note.getNote?.() || "");
      const key = previousBlock.attachmentKey;
      if (!key) return false;
      let nextContent = stripInlinePayloadForType(content, payload.payloadType);
      if (collectPayloadAnchors(nextContent).get(payload.payloadType) !== key) {
        nextContent = appendPayloadAnchor(
          nextContent,
          payload.payloadType,
          key,
        );
      }
      if (nextContent === content) return false;
      await beforeEffect?.("effect");
      await updateNoteContentDirect(note, nextContent, {
        inNativeTransaction: options.inNativeTransaction,
      });
      beforeEffect?.markWritten([
        { kind: "item", ref: canonicalItemRef(note) },
      ]);
      return true;
    });
    return {
      note,
      payload: canonicalPayloadSummary(
        contentUpdated
          ? { ...previousBlock, anchorStatus: "present" }
          : previousBlock,
        note,
      ),
      outcome: contentUpdated ? ("replaced" as const) : ("unchanged" as const),
      createdAttachment: null,
      removedAttachment: null,
      deferredAttachmentRef: null,
      attachmentStoragePath: null,
    };
  }
  const payloadType = payload.payloadType;
  const envelope = buildWorkbenchPayloadEnvelope({
    noteId: note.id || null,
    noteKey: note.key,
    parentId:
      (note as unknown as { parentID?: unknown; parentItemID?: unknown })
        .parentID ||
      (note as unknown as { parentItemID?: unknown }).parentItemID ||
      null,
    noteKind: payload.noteKind,
    payloadType,
    schemaVersion: payload.schemaVersion,
    format: payload.format,
    value: payload.value,
  });
  const bytes = options.stagedFile
    ? null
    : buildWorkbenchPayloadImageBytes(envelope);
  const zotero = resolveZotero();
  if (
    (!options.inNativeTransaction &&
      typeof zotero.Attachments?.importEmbeddedImage !== "function") ||
    (options.inNativeTransaction && !options.stagedFile)
  ) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "staging",
      "retry_same_operation",
      { reason: "capability", kind: "attachment" },
      "Zotero embedded image import is unavailable",
    );
  }
  let attachment: Zotero.Item;
  let attachmentStoragePath = "";
  try {
    attachment = await native(async () => {
      await beforeEffect?.("effect");
      const imported = options.inNativeTransaction
        ? await importPreparedNoteImageInNativeTransaction(note, {
            preparedFile: options.stagedFile!,
          })
        : {
            attachment: await zotero.Attachments.importEmbeddedImage({
              blob: blobFromBytes(bytes!, "image/png"),
              parentItemID: note.id,
            }),
            storagePath: "",
          };
      attachmentStoragePath = imported.storagePath;
      beforeEffect?.markWritten([
        {
          kind: "item",
          ref: {
            libraryId: normalizeLibraryId(note.libraryID),
            key: trimText(note.key),
          },
        },
      ]);
      return imported.attachment;
    });
  } catch (error) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "staging",
      "retry_same_operation",
      { phase: "staging", recovery: "retry_same_operation" },
      error instanceof Error
        ? error.message
        : "attachment record staging failed",
      [
        {
          kind: "item",
          ref: {
            libraryId: normalizeLibraryId(note.libraryID),
            key: trimText(note.key),
          },
        },
      ],
    );
  }
  const attachmentKey = await native(() => trimText(attachment?.key));
  const originalContent = await native(() => String(note.getNote?.() || ""));
  try {
    if (!attachmentKey) throw new Error("payload attachment has no key");
    await native(async () => {
      await beforeEffect?.("effect");
      await updateNoteContentDirect(
        note,
        appendPayloadAnchor(
          stripInlinePayloadForType(originalContent, payloadType),
          payloadType,
          attachmentKey,
        ),
        { inNativeTransaction: options.inNativeTransaction },
      );
      beforeEffect?.markWritten([
        {
          kind: "item",
          ref: {
            libraryId: normalizeLibraryId(note.libraryID),
            key: trimText(note.key),
          },
        },
      ]);
    });
  } catch (error) {
    if (attachmentStoragePath) {
      try {
        await removeRuntimePath(attachmentStoragePath);
      } catch {
        // The attachment compensation below remains the primary cleanup path.
      }
    }
    try {
      await native(() =>
        updateNoteContentDirect(note, originalContent, {
          inNativeTransaction: options.inNativeTransaction,
        }),
      );
    } catch {
      // Preserve the payload commit failure and continue attachment cleanup.
    }
    const attachmentRef = await native(() => ({
      kind: "item" as const,
      ref: {
        libraryId: normalizeLibraryId(attachment.libraryID),
        key: trimText(attachment.key),
      },
    }));
    let residualRefs: (typeof attachmentRef)[] = [];
    try {
      await native(() =>
        brokerMutationPrimitives.attachment.remove(attachment, {
          inNativeTransaction: options.inNativeTransaction,
        }),
      );
    } catch {
      residualRefs = [attachmentRef];
    }
    throw new MutationAuthorityExecutionError(
      residualRefs.length ? "repair_required" : "failed",
      "execution_failed",
      "compensation",
      residualRefs.length ? "manual_repair" : "retry_same_operation",
      {
        phase: "cleanup",
        recovery: residualRefs.length
          ? "manual_repair"
          : "retry_same_operation",
        affectedCount: 1,
        residualCount: residualRefs.length,
      },
      error instanceof Error ? error.message : "note payload commit failed",
      [attachmentRef],
      residualRefs,
    );
  }
  let removedAttachment: {
    ref: ReturnType<typeof canonicalItemRef>;
    before: ReturnType<typeof canonicalItemVersion>;
  } | null = null;
  let deferredAttachmentRef: ReturnType<typeof canonicalItemRef> | null = null;
  const old = previousBlock;
  if (old?.attachmentKey && old.attachmentKey !== attachmentKey) {
    const oldAttachment = await native(
      () =>
        zotero.Items.getByLibraryAndKey?.(
          normalizeLibraryId(
            (note as unknown as { libraryID?: unknown }).libraryID,
          ),
          old.attachmentKey!,
        ) || null,
    );
    if (oldAttachment) {
      const parentId = await native(
        () =>
          (
            oldAttachment as unknown as {
              parentID?: unknown;
              parentItemID?: unknown;
            }
          ).parentID ||
          (oldAttachment as unknown as { parentItemID?: unknown }).parentItemID,
      );
      if (Number(parentId) === Number(note.id)) {
        const oldAttachmentEvidence = await native(() => ({
          ref: canonicalItemRef(oldAttachment),
          before: canonicalItemVersion(oldAttachment),
        }));
        if (options.deferMigrationAttachmentCleanup) {
          deferredAttachmentRef = oldAttachmentEvidence.ref;
        } else {
          try {
            await native(async () => {
              await beforeEffect?.("effect");
              return brokerMutationPrimitives.attachment.remove(
                oldAttachment!,
                {
                  inNativeTransaction: options.inNativeTransaction,
                },
              );
            });
            removedAttachment = oldAttachmentEvidence;
            beforeEffect?.markRemoved([
              { kind: "item", ref: oldAttachmentEvidence.ref },
            ]);
            beforeEffect?.markWritten([
              { kind: "item", ref: canonicalItemRef(note) },
            ]);
          } catch (error) {
            const residualRef = {
              kind: "item" as const,
              ref: oldAttachmentEvidence.ref,
            };
            throw new MutationAuthorityExecutionError(
              "repair_required",
              "execution_failed",
              "compensation",
              "manual_repair",
              {
                phase: "cleanup",
                recovery: "manual_repair",
                affectedCount: 2,
                residualCount: 1,
              },
              error instanceof Error
                ? error.message
                : "old payload cleanup failed",
              [
                {
                  kind: "item",
                  ref: {
                    libraryId: normalizeLibraryId(note.libraryID),
                    key: trimText(note.key),
                  },
                },
                residualRef,
              ],
              [residualRef],
            );
          }
        }
      }
    }
  }
  const createdAttachment = await native(() => ({
    item: attachment,
    ref: canonicalItemRef(attachment),
    after: canonicalItemVersion(attachment),
  }));
  return {
    note,
    payload: canonicalPayloadSummary(
      {
        source: "embedded-image-attachment",
        sourceStorage: "embedded-image-attachment-v2",
        payloadStorageVersion: 2,
        payloadHash: requestedHash,
        logicalSchemaVersion: payload.schemaVersion,
        anchorStatus: "present",
        payloadType,
        noteKind: payload.noteKind,
        version: payload.schemaVersion,
        encoding: "embedded-image-attachment",
        encodedValue: "",
        estimatedSize: new TextEncoder().encode(
          payload.format === "json"
            ? JSON.stringify(payload.value)
            : String(payload.value),
        ).byteLength,
        payload: payload.value,
        ...(payload.format === "markdown"
          ? { markdown: String(payload.value) }
          : {}),
        format: payload.format,
        attachmentKey,
        attachmentId: attachment.id || null,
      },
      note,
    ),
    outcome:
      previous.length === 0 ? ("created" as const) : ("replaced" as const),
    createdAttachment,
    removedAttachment,
    deferredAttachmentRef,
    attachmentStoragePath: attachmentStoragePath || null,
  };
}
function canonicalItemVersion(item: Zotero.Item) {
  const detail = serializeItemDetail(item);
  const deleted = Boolean(
    (item as Zotero.Item & { deleted?: unknown }).deleted,
  );
  return {
    revision: detail.revision,
    state: deleted ? ("trashed" as const) : ("active" as const),
  };
}

function canonicalMutationItemResult(item: Zotero.Item): MutationItemResultDto {
  const detail = serializeItemDetail(item);
  return {
    ref: { libraryId: detail.libraryId, key: detail.key },
    revision: detail.revision,
    itemType: detail.itemType,
    title: detail.title,
    fields: detail.fields,
    creators: detail.creators,
    tags: detail.tags,
    collectionIds: detail.collections,
    relatedItemKeys: detail.relatedItemKeys,
  };
}

function normalizeItemUpdateMetadataRequest(
  request: ItemUpdateMetadataRequest,
): ItemUpdateMetadataRequest {
  const itemRef = canonicalItemRef(request.itemRef);
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: "item.updateMetadata",
    });
  }
  const fields = request.patch?.fields;
  const creators = request.patch?.creators;
  if (fields === undefined && creators === undefined) {
    throw capabilityError("invalid_request", "metadata patch is empty", {
      reason: "missing_field",
      field: "patch",
      operation: "item.updateMetadata",
    });
  }
  if (fields !== undefined) {
    if (!fields || Array.isArray(fields) || typeof fields !== "object") {
      throw capabilityError("invalid_request", "fields patch is invalid", {
        reason: "invalid_type",
        field: "patch.fields",
        operation: "item.updateMetadata",
      });
    }
    if (Object.keys(fields).length > 512) {
      throw capabilityError("resource_limited", "fields patch is too large", {
        resource: "entries",
        limit: 512,
        observed: Object.keys(fields).length,
      });
    }
    for (const [field, value] of Object.entries(fields)) {
      if (
        !field.trim() ||
        (typeof value !== "string" && value !== null) ||
        (typeof value === "string" && value.length > FIELD_TEXT_LIMIT)
      ) {
        throw capabilityError("invalid_request", "field patch is invalid", {
          reason: "invalid_value",
          field: `patch.fields.${field}`,
          operation: "item.updateMetadata",
        });
      }
    }
  }
  if (creators !== undefined && !Array.isArray(creators)) {
    throw capabilityError("invalid_request", "creators patch is invalid", {
      reason: "invalid_type",
      field: "patch.creators",
      operation: "item.updateMetadata",
    });
  }
  const normalized = {
    operation: "item.updateMetadata" as const,
    operationId,
    itemRef,
    patch: {
      ...(fields !== undefined
        ? {
            fields: Object.fromEntries(
              Object.entries(fields)
                .map(([field, value]) => [field.trim(), value] as const)
                .sort(([left], [right]) => left.localeCompare(right)),
            ),
          }
        : {}),
      ...(creators !== undefined
        ? {
            creators: creators.map((creator) => ({
              ...(creator.firstName !== undefined
                ? { firstName: trimText(creator.firstName) }
                : {}),
              ...(creator.lastName !== undefined
                ? { lastName: trimText(creator.lastName) }
                : {}),
              ...(trimText(creator.name)
                ? { name: trimText(creator.name) }
                : {}),
              ...(trimText(creator.creatorType)
                ? { creatorType: trimText(creator.creatorType) }
                : {}),
            })),
          }
        : {}),
    },
  };
  assertWorkflowHostStrictJsonValue(normalized as unknown as JsonValue);
  return normalized;
}

function mutationAdmissionError(error: MutationAuthorityAdmissionError) {
  return new ZoteroHostCapabilityError(
    error.code,
    error.message,
    error.details as never,
  );
}

async function listMutationPayloadBlocks(
  note: Zotero.Item,
  control?: WorkflowCallControl,
  maxPayloadBytes?: number,
  options: { recoverPayloadErrors?: boolean } = {},
) {
  const blocks: ZoteroNotePayloadBlock[] = [];
  let cursor: string | undefined;
  for (;;) {
    throwIfWorkflowCallCanceled(control);
    const page = await listNotePayloadBlocksForItemPage(
      note,
      { limit: 100, ...(cursor ? { cursor } : {}) },
      {
        runNativeSlice: (run) => withZoteroHostSlice(control, run),
        checkCanceled: () => throwIfWorkflowCallCanceled(control),
        ...(maxPayloadBytes ? { maxPayloadBytes } : {}),
        ...(options.recoverPayloadErrors ? { recoverPayloadErrors: true } : {}),
      },
    );
    blocks.push(...page.blocks);
    if (!page.hasMore) return blocks;
    if (!page.nextCursor) {
      throw capabilityError(
        "execution_failed",
        "note payload source returned an invalid continuation",
        { phase: "adapter", recovery: "retry_same_operation" },
      );
    }
    cursor = page.nextCursor;
  }
}

async function readMigrationPayloadsBeforeWrite(
  note: Zotero.Item,
  control?: WorkflowCallControl,
) {
  try {
    return await listMutationPayloadBlocks(
      note,
      control,
      MIGRATION_NOTE_PAYLOAD_MAX_BYTES,
    );
  } catch (error) {
    if (error instanceof ZoteroNotePayloadAttachmentMissingError) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "not_found",
        "read",
        "refresh_and_retry_new_operation",
        { kind: "attachment" },
        error.message,
      );
    }
    throw error;
  }
}

async function readCanonicalAttachmentsForTransfer(
  ref: ZoteroHostItemRefInput,
  control: WorkflowCallControl = {},
  options: { failurePolicy?: "fail_fast" | "record_partial" } = {},
) {
  const owner = await withZoteroHostSlice(control, () => requireItem(ref));
  const ownerRef = await withZoteroHostSlice(control, () =>
    canonicalItemRef(owner),
  );
  const noteOwner = await withZoteroHostSlice(
    control,
    () => owner.isNote?.() === true,
  );
  const partial = options.failurePolicy === "record_partial";
  const attachments: AttachmentDetailDto[] = [];
  const issues: ManagedNoteTransferIssue[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await withZoteroHostSlice(control, () =>
      queryZoteroChildItemPage({
        domain: "attachments",
        libraryId: ownerRef.libraryId,
        parentItemId: Number((owner as any).id),
        limit: 100,
        ...(cursor ? { cursor } : {}),
      }),
    );
    for (const attachment of page.items) {
      const attachmentRef = await withZoteroHostSlice(control, () =>
        canonicalItemRef(attachment),
      );
      try {
        const linkMode = await withZoteroHostSlice(control, () =>
          canonicalAttachmentLinkMode(attachment),
        );
        const path = await readAttachmentPathOutsideHostSlice(
          attachment,
          linkMode,
        );
        attachments.push(
          await withZoteroHostSlice(control, () =>
            canonicalAttachmentDetail(attachment, path),
          ),
        );
      } catch (error) {
        if (!partial || isWorkflowExportFatalError(error, control)) throw error;
        issues.push({
          code: "export_unit_failed",
          stage: "attachment",
          ...(noteOwner ? { noteRef: ownerRef } : {}),
          attachmentRef,
          errorCode: String(
            (error as { code?: string })?.code || "read_failed",
          ),
          outcome: "skipped",
        });
      }
    }
    if (!page.hasMore) break;
    if (!page.nextCursor) {
      throw capabilityError(
        "execution_failed",
        "attachment source returned an invalid continuation",
        { phase: "read", recovery: "retry_same_operation" },
      );
    }
    cursor = page.nextCursor;
  }
  return { attachments, issues };
}

async function readCanonicalNoteRefsForTransfer(
  ref: ZoteroHostItemRefInput,
  control: WorkflowCallControl = {},
) {
  const owner = await withZoteroHostSlice(control, () => requireItem(ref));
  const ownerRef = await withZoteroHostSlice(control, () =>
    canonicalItemRef(owner),
  );
  const notes: ZoteroHostItemRefInput[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await withZoteroHostSlice(control, () =>
      queryZoteroChildItemPage({
        domain: "notes",
        libraryId: ownerRef.libraryId,
        parentItemId: Number((owner as any).id),
        limit: 100,
        ...(cursor ? { cursor } : {}),
      }),
    );
    for (const note of page.items) {
      if (!note.isNote?.()) throw canonicalReadFailure("note");
      notes.push(
        await withZoteroHostSlice(control, () => canonicalItemRef(note)),
      );
    }
    if (!page.hasMore) return notes;
    if (!page.nextCursor) {
      throw capabilityError(
        "execution_failed",
        "note source returned an invalid continuation",
        { phase: "read", recovery: "retry_same_operation" },
      );
    }
    cursor = page.nextCursor;
  }
}

async function executeItemCreate(
  request: Extract<MutationExecuteRequest, { operation: "item.create" }>,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  semanticInput?: JsonValue,
): Promise<MutationExecutionResult<JsonObject>> {
  const operationId = trimText(request.operationId, 129);
  const itemType = trimText(request.itemType, 128);
  const libraryId =
    parsePositiveInteger(request.libraryId) || normalizeLibraryId(undefined);
  if (!operationId || operationId.length > 128 || !itemType) {
    throw capabilityError("invalid_request", "item create request is invalid", {
      reason: "invalid_value",
      operation: "item.create",
    });
  }
  try {
    await withZoteroHostSlice(control, () =>
      resolveZotero().ItemTypes.getID(itemType),
    );
  } catch {
    throw capabilityError("invalid_request", "item type is unsupported", {
      reason: "unsupported_value",
      field: "itemType",
      operation: "item.create",
    });
  }
  const fields = await withZoteroHostSlice(control, () => {
    const probe = new (resolveZotero().Item as typeof Zotero.Item)(
      itemType as any,
    );
    return Object.keys(request.fields || {}).length
      ? validateFieldPatch(probe, request.fields)
      : {};
  });
  const tags = Array.from(new Set(request.initialTags || [])).map((tag) =>
    trimText(tag, TAG_TEXT_LIMIT),
  );
  const collectionRefs = (request.collectionRefs || []).map(
    canonicalCollectionRef,
  );
  const collections: Zotero.Collection[] = [];
  for (const ref of collectionRefs) {
    const collection = await withZoteroHostSlice(control, () =>
      resolveCollection(ref),
    );
    if (!collection) throw notFoundError("collection", ref);
    collections.push(collection);
  }
  const relatedRefs = (request.initialRelatedRefs || []).map(canonicalItemRef);
  const related: Zotero.Item[] = [];
  for (const ref of relatedRefs) {
    related.push(
      await withZoteroHostSlice(control, () =>
        requireItem(ref, "related item"),
      ),
    );
  }
  const normalized = {
    operation: "item.create" as const,
    operationId,
    libraryId,
    itemType,
    fields,
    creators: request.creators || [],
    initialTags: tags,
    collectionRefs,
    initialRelatedRefs: relatedRefs,
  };
  try {
    return (await executeReservedMutation<object>({
      scope,
      operationId,
      operation: "item.create",
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        await withZoteroHostSlice(control, () => {
          if (collectionRefs.length) {
            for (const ref of collectionRefs) {
              if (!resolveCollection(ref))
                throw notFoundError("collection", ref);
            }
          }
          for (const ref of relatedRefs) requireItem(ref, "related item");
        });
      },
      async execute() {
        let created: Zotero.Item | null = null;
        try {
          created = await withZoteroHostSlice(control, async () => {
            await beforeEffect?.("effect");
            return brokerMutationPrimitives.item.create({
              itemType,
              libraryID: libraryId,
              fields,
            });
          });
          if (request.creators !== undefined) {
            await withZoteroHostSlice(control, () =>
              brokerMutationPrimitives.parent.updateMetadata(created!, {
                creators: request.creators,
              }),
            );
          }
          if (tags.length)
            await withZoteroHostSlice(control, () =>
              brokerMutationPrimitives.tag.add(created!, tags),
            );
          for (const collection of collections) {
            await withZoteroHostSlice(control, () =>
              brokerMutationPrimitives.collection.add(created!, collection),
            );
          }
          if (related.length)
            await withZoteroHostSlice(control, () =>
              brokerMutationPrimitives.parent.addRelated(created!, related),
            );
        } catch (primary) {
          if (!created) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "execution_failed",
              "commit",
              "retry_same_operation",
              { phase: "commit", recovery: "retry_same_operation" },
              primary instanceof Error ? primary.message : "item create failed",
            );
          }
          const ref = await withZoteroHostSlice(control, () => ({
            libraryId: normalizeLibraryId(created!.libraryID),
            key: trimText(created!.key),
          }));
          try {
            await withZoteroHostSlice(control, () =>
              brokerMutationPrimitives.item.remove(created!),
            );
          } catch {
            throw new MutationAuthorityExecutionError(
              "repair_required",
              "execution_failed",
              "compensation",
              "manual_repair",
              {
                phase: "cleanup",
                recovery: "manual_repair",
                affectedCount: 1,
                residualCount: 1,
              },
              primary instanceof Error
                ? primary.message
                : "item initialization failed",
              [{ kind: "item", ref }],
              [{ kind: "item", ref }],
            );
          }
          throw new MutationAuthorityExecutionError(
            "failed",
            "execution_failed",
            "compensation",
            "retry_same_operation",
            {
              phase: "cleanup",
              recovery: "retry_same_operation",
              affectedCount: 1,
            },
            primary instanceof Error
              ? primary.message
              : "item initialization failed",
            [{ kind: "item", ref }],
          );
        }
        return withZoteroHostSlice(control, () => {
          const ref = {
            libraryId: normalizeLibraryId(created!.libraryID),
            key: trimText(created!.key),
          };
          const afterItem = requireItem(ref, "created item");
          const after = canonicalItemVersion(afterItem);
          return {
            outcome: "committed" as const,
            changes: [
              {
                entity: { kind: "item" as const, ref },
                effect: "created" as const,
                before: null,
                after,
              },
            ],
            result: { item: canonicalMutationItemResult(afterItem) },
          };
        });
      },
    })) as MutationExecutionResult<JsonObject>;
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

async function executeItemChangeType(
  request: Extract<MutationExecuteRequest, { operation: "item.changeType" }>,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  semanticInput?: JsonValue,
): Promise<MutationExecutionResult<JsonObject>> {
  const normalized = {
    operation: "item.changeType" as const,
    operationId: trimText(request.operationId, 129),
    itemRef: canonicalItemRef(request.itemRef),
    targetItemType: trimText(request.targetItemType, 128),
    incompatibleData: request.incompatibleData,
  };
  if (
    !normalized.operationId ||
    normalized.operationId.length > 128 ||
    !normalized.targetItemType ||
    !["reject", "move_to_extra", "drop"].includes(normalized.incompatibleData)
  ) {
    throw capabilityError("invalid_request", "change type request is invalid", {
      reason: "invalid_value",
      operation: "item.changeType",
    });
  }
  try {
    return await executeReservedMutation<JsonObject>({
      scope,
      operationId: normalized.operationId,
      operation: normalized.operation,
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        await withZoteroHostSlice(control, () => {
          const basis = buildItemChangeTypePreview(normalized);
          if (
            normalized.incompatibleData === "reject" &&
            (basis.plan.dropped.length || basis.plan.movedToExtra.length)
          ) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "conflict",
              "read",
              "refresh_and_retry_new_operation",
              { reason: "ambiguous_state", kind: "item" },
              "incompatible item data prevents conversion",
            );
          }
        });
      },
      async execute() {
        const basis = await withZoteroHostSlice(control, async () => {
          await beforeEffect?.("read");
          return buildItemChangeTypePreview(normalized);
        });
        if (
          normalized.incompatibleData === "reject" &&
          (basis.plan.dropped.length || basis.plan.movedToExtra.length)
        ) {
          throw new MutationAuthorityExecutionError(
            "failed",
            "conflict",
            "read",
            "refresh_and_retry_new_operation",
            { reason: "ambiguous_state", kind: "item" },
            "incompatible item data prevents conversion",
          );
        }
        const { item, before } = await withZoteroHostSlice(control, () => {
          const item = requireItem(normalized.itemRef, "item");
          return { item, before: canonicalItemVersion(item) };
        });
        if (item.itemType !== normalized.targetItemType) {
          try {
            await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              await brokerMutationPrimitives.parent.updateMetadata(item, {
                itemType: normalized.targetItemType,
                fields: basis.plan.resultFields,
                creators: basis.plan.resultCreators,
              });
              beforeEffect?.markWritten([
                { kind: "item", ref: normalized.itemRef },
              ]);
            });
          } catch (error) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "execution_failed",
              "commit",
              "retry_same_operation",
              { phase: "commit", recovery: "retry_same_operation" },
              error instanceof Error ? error.message : "item conversion failed",
              [{ kind: "item", ref: normalized.itemRef }],
            );
          }
        }
        const afterItem = await withZoteroHostSlice(control, () =>
          requireItem(normalized.itemRef, "item"),
        );
        if (afterItem.itemType !== normalized.targetItemType) {
          throw new MutationAuthorityExecutionError(
            "unknown",
            "execution_failed",
            "verification",
            "reconcile",
            { phase: "verification", recovery: "reconcile" },
            "item type conversion could not be confirmed",
            [{ kind: "item", ref: normalized.itemRef }],
          );
        }
        const after = canonicalItemVersion(afterItem);
        const outcome =
          before.revision === after.revision ? "unchanged" : "committed";
        return {
          outcome,
          changes: [
            {
              entity: { kind: "item", ref: normalized.itemRef },
              effect: outcome === "committed" ? "updated" : "unchanged",
              before,
              after,
            },
          ],
          result: { item: canonicalMutationItemResult(afterItem) },
        };
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

function canonicalMutationCollectionResult(collection: Zotero.Collection) {
  const dto = serializeCollection(collection);
  return {
    ref: { libraryId: dto.libraryId, key: dto.key },
    revision: canonicalCollectionVersion(collection).revision,
    name: dto.name,
    parentRef: dto.parentKey
      ? { libraryId: dto.libraryId, key: dto.parentKey }
      : null,
  };
}

function membershipRefIdentity(ref: ZoteroHostItemRefInput) {
  return `${ref.libraryId}:${ref.key}`;
}

function normalizeCollectionMembershipRefs(
  operation: "collection.create" | "collection.updateMembership",
  add: ZoteroHostItemRefInput[],
  remove: ZoteroHostItemRefInput[],
  options: { allowEmpty?: boolean } = {},
) {
  const normalizeRefs = (refs: ZoteroHostItemRefInput[]) =>
    Array.from(
      new Map(
        refs
          .map(canonicalItemRef)
          .map((ref) => [membershipRefIdentity(ref), ref]),
      ).values(),
    ).sort((left, right) => {
      const leftId = membershipRefIdentity(left);
      const rightId = membershipRefIdentity(right);
      return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
    });
  const addRefs = normalizeRefs(add);
  const removeRefs = normalizeRefs(remove);
  if (
    (!options.allowEmpty && addRefs.length + removeRefs.length === 0) ||
    addRefs.length + removeRefs.length > mutationPreviewTargetLimit ||
    addRefs.some((ref) =>
      removeRefs.some(
        (other) => membershipRefIdentity(other) === membershipRefIdentity(ref),
      ),
    )
  ) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "invalid_request",
      "validation",
      "refresh_and_retry_new_operation",
      { reason: "invalid_combination", operation },
      "membership delta is empty, overlapping, or exceeds the hard limit",
    );
  }
  return { addRefs, removeRefs };
}

function resolveCollectionMembershipTargets(
  operation: "collection.create" | "collection.updateMembership",
  refs: ZoteroHostItemRefInput[],
  libraryId: number,
) {
  return refs.map((ref) => {
    if (ref.libraryId !== libraryId) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "invalid_request",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "invalid_combination", operation },
        "collection membership targets must belong to one library",
      );
    }
    const item = requireItem(ref, "member item");
    if (normalizeLibraryId(item.libraryID) !== libraryId) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "invalid_request",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "invalid_combination", operation },
        "collection membership targets must belong to one library",
      );
    }
    if (canonicalItemState(item) !== "active") {
      throw new MutationAuthorityExecutionError(
        "failed",
        "invalid_request",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "invalid_value", operation },
        "collection membership targets must be active items",
      );
    }
    if (item.isAttachment?.() || (item as any).isAnnotation?.()) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "invalid_ref",
        "validation",
        "refresh_and_retry_new_operation",
        { kind: "item", reason: "wrong_kind" },
        "collection membership targets must be regular items or notes",
      );
    }
    return { ref, item };
  });
}

function assertCollectionPlacementTarget(
  operation: "collection.update",
  collection: Zotero.Collection,
  collectionRef: ZoteroHostCollectionRefInput,
  parentRef: ZoteroHostCollectionRefInput,
) {
  const parent = resolveCollection(parentRef);
  if (!parent) throw notFoundError("collection", parentRef);
  if (
    normalizeLibraryId((parent as any).libraryID) !== collectionRef.libraryId
  ) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "invalid_request",
      "validation",
      "refresh_and_retry_new_operation",
      { reason: "invalid_combination", operation },
      "collection parent must belong to the same library",
    );
  }
  const targetId = Number((collection as any).id);
  const visited = new Set<number>();
  let cursor: Zotero.Collection | null = parent;
  while (cursor) {
    const cursorId = Number((cursor as any).id);
    if (cursorId === targetId) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "invalid_request",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "invalid_combination", operation },
        "collection parent would create a cycle",
      );
    }
    if (visited.has(cursorId)) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "conflict",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "ambiguous_state" },
        "collection ancestor chain contains a cycle",
      );
    }
    visited.add(cursorId);
    const parentId: number = Number((cursor as any).parentID || 0);
    if (!parentId) break;
    cursor =
      (
        resolveZotero().Collections as unknown as {
          get?: (id: number) => Zotero.Collection | undefined;
        }
      ).get?.(parentId) || null;
    if (!cursor) {
      throw new MutationAuthorityExecutionError(
        "failed",
        "conflict",
        "validation",
        "refresh_and_retry_new_operation",
        { reason: "ambiguous_state" },
        "collection ancestor chain could not be fully read",
      );
    }
  }
  return parent;
}

type CanonicalRelatedMutationRequest =
  | Extract<MutationExecuteRequest, { operation: "item.addRelated" }>
  | Extract<MutationExecuteRequest, { operation: "item.removeRelated" }>;

type CanonicalRelatedMutationInput = Readonly<{
  operation: "item.addRelated" | "item.removeRelated";
  sourceRef: ZoteroHostItemRefInput;
  relatedRefs: ZoteroHostItemRefInput[];
}>;

type PreparedCanonicalRelatedMutation = CanonicalRelatedMutationInput &
  Readonly<{
    source: Zotero.Item;
    related: Zotero.Item[];
    before: ReturnType<typeof canonicalItemVersion>;
    current: string[];
  }>;

function isCanonicalRelatedMutationRequest(request: {
  operation?: unknown;
}): request is CanonicalRelatedMutationRequest {
  return (
    request.operation === "item.addRelated" ||
    request.operation === "item.removeRelated"
  );
}

function relatedMutationValidationError(
  operation: CanonicalRelatedMutationInput["operation"],
  reason: "invalid_value" | "invalid_combination",
  message: string,
  field?: string,
): never {
  throw capabilityError("invalid_request", message, {
    reason,
    operation,
    ...(field ? { field } : {}),
  });
}

function normalizeCanonicalRelatedMutationInput(
  request: Pick<
    CanonicalRelatedMutationInput,
    "operation" | "sourceRef" | "relatedRefs"
  >,
): CanonicalRelatedMutationInput {
  if (!Array.isArray(request.relatedRefs)) {
    throw capabilityError("invalid_request", "relatedRefs must be an array", {
      reason: "invalid_type",
      field: "relatedRefs",
      operation: request.operation,
    });
  }
  if (!request.relatedRefs.length) {
    throw capabilityError("invalid_request", "relatedRefs must not be empty", {
      reason: "missing_field",
      field: "relatedRefs",
      operation: request.operation,
    });
  }
  const relatedRefs = Array.from(
    new Map(
      request.relatedRefs
        .map(canonicalItemRef)
        .map((ref) => [`${ref.libraryId}\n${ref.key}`, ref] as const),
    ).values(),
  );
  if (relatedRefs.length > 100) {
    throw capabilityError(
      "resource_limited",
      "relatedRefs exceeds the target limit",
      { resource: "entries", limit: 100, observed: relatedRefs.length },
    );
  }
  return {
    operation: request.operation,
    sourceRef: canonicalItemRef(request.sourceRef),
    relatedRefs,
  };
}

function normalizeCanonicalRelatedMutationRequest(
  request: CanonicalRelatedMutationRequest,
): CanonicalRelatedMutationRequest {
  const normalized = normalizeCanonicalRelatedMutationInput(request);
  const operationId = trimText(request.operationId, 129);
  return normalized.operation === "item.addRelated"
    ? { ...normalized, operationId }
    : { ...normalized, operationId };
}

function prepareCanonicalRelatedMutation(
  input: CanonicalRelatedMutationInput,
): PreparedCanonicalRelatedMutation {
  const source = requireItem(input.sourceRef, "source item");
  if (canonicalItemState(source) !== "active") {
    relatedMutationValidationError(
      input.operation,
      "invalid_value",
      "source item is deleted or trashed",
      "sourceRef",
    );
  }
  const related = input.relatedRefs.map((relatedRef) => {
    if (
      input.sourceRef.libraryId === relatedRef.libraryId &&
      input.sourceRef.key === relatedRef.key
    ) {
      relatedMutationValidationError(
        input.operation,
        "invalid_combination",
        "related item endpoints must be distinct",
        "relatedRefs",
      );
    }
    if (input.sourceRef.libraryId !== relatedRef.libraryId) {
      relatedMutationValidationError(
        input.operation,
        "invalid_combination",
        "related item endpoints must belong to one library",
        "relatedRefs",
      );
    }
    const item = requireItem(relatedRef, "related item");
    if (canonicalItemState(item) !== "active") {
      relatedMutationValidationError(
        input.operation,
        "invalid_value",
        "related item is deleted or trashed",
        "relatedRefs",
      );
    }
    return item;
  });
  return {
    ...input,
    source,
    related,
    before: canonicalItemVersion(source),
    current: Array.isArray((source as { relatedItems?: unknown }).relatedItems)
      ? [...(source as { relatedItems: string[] }).relatedItems]
      : [],
  };
}

async function preflightOtherCanonicalMutationDomain(
  request: Exclude<
    MutationExecuteRequest,
    | { operation: "item.create" }
    | { operation: "item.updateMetadata" }
    | { operation: "item.changeType" }
    | { operation: "collection.remove" }
  >,
  control?: WorkflowCallControl,
) {
  const semanticRequest = isCanonicalRelatedMutationRequest(request)
    ? normalizeCanonicalRelatedMutationRequest(request)
    : request;
  if (request.operation === "item.updateTags") {
    await withZoteroHostSlice(control, () =>
      requireItem(canonicalItemRef(request.itemRef), "item"),
    );
    return;
  }
  if (isCanonicalRelatedMutationRequest(semanticRequest)) {
    await withZoteroHostSlice(control, () =>
      prepareCanonicalRelatedMutation(semanticRequest),
    );
    return;
  }
  if (request.operation === "collection.create") {
    const name = trimText(request.name, 1024);
    if (!name) {
      throw capabilityError("invalid_request", "collection name is required", {
        reason: "invalid_value",
        field: "name",
        operation: request.operation,
      });
    }
    await withZoteroHostSlice(control, () => {
      const libraryId =
        request.placement.kind === "child"
          ? (() => {
              const parent = resolveCollection(
                canonicalCollectionRef(request.placement.parentRef),
              );
              if (!parent)
                throw notFoundError("collection", request.placement.parentRef);
              return normalizeLibraryId((parent as any).libraryID);
            })()
          : parsePositiveInteger(request.placement.libraryId) ||
            normalizeLibraryId(undefined);
      const refs = normalizeCollectionMembershipRefs(
        request.operation,
        request.initialMemberRefs || [],
        [],
        { allowEmpty: true },
      ).addRefs;
      resolveCollectionMembershipTargets(request.operation, refs, libraryId);
    });
    return;
  }
  if (request.operation === "collection.update") {
    await withZoteroHostSlice(control, () => {
      const collectionRef = canonicalCollectionRef(request.collectionRef);
      const collection = resolveCollection(collectionRef);
      if (!collection) throw notFoundError("collection", collectionRef);
      if (
        request.patch.name !== undefined &&
        !trimText(request.patch.name, 1024)
      ) {
        throw capabilityError(
          "invalid_request",
          "collection name is required",
          {
            reason: "invalid_value",
            field: "patch.name",
            operation: request.operation,
          },
        );
      }
      if (
        request.patch.parentRef !== undefined &&
        request.patch.parentRef !== null
      ) {
        assertCollectionPlacementTarget(
          request.operation,
          collection,
          collectionRef,
          canonicalCollectionRef(request.patch.parentRef),
        );
      }
    });
    return;
  }
  if (request.operation === "collection.updateMembership") {
    const { addRefs, removeRefs } = normalizeCollectionMembershipRefs(
      request.operation,
      request.add,
      request.remove,
    );
    await withZoteroHostSlice(control, () => {
      const collectionRef = canonicalCollectionRef(request.collectionRef);
      if (!resolveCollection(collectionRef))
        throw notFoundError("collection", collectionRef);
      resolveCollectionMembershipTargets(
        request.operation,
        [...addRefs, ...removeRefs],
        collectionRef.libraryId,
      );
    });
  }
}

async function executeOtherCanonicalMutation(
  request: Exclude<
    MutationExecuteRequest,
    | { operation: "item.create" }
    | { operation: "item.updateMetadata" }
    | { operation: "item.changeType" }
    | { operation: "collection.remove" }
  >,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  canonicalSemanticInput?: JsonValue,
): Promise<MutationExecutionResult<JsonObject>> {
  const semanticRequest = isCanonicalRelatedMutationRequest(request)
    ? normalizeCanonicalRelatedMutationRequest(request)
    : request;
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: semanticRequest.operation,
    });
  }
  assertWorkflowHostStrictJsonValue(request as unknown as JsonValue);
  try {
    return (await executeReservedMutation<object>({
      scope,
      operationId,
      operation: request.operation,
      semanticInput:
        canonicalSemanticInput || (semanticRequest as unknown as JsonValue),
      control,
      preflight: () => preflightOtherCanonicalMutationDomain(request, control),
      async execute() {
        switch (request.operation) {
          case "item.updateTags": {
            const itemRef = canonicalItemRef(request.itemRef);
            const { item, before, current } = await withZoteroHostSlice(
              control,
              async () => {
                await beforeEffect?.("read");
                const item = requireItem(itemRef, "item");
                const before = canonicalItemVersion(item);
                return {
                  item,
                  before,
                  current: failClosedMutationTags(item, itemRef),
                };
              },
            );
            const add = Array.from(
              new Set(request.add.map((tag) => trimText(tag, TAG_TEXT_LIMIT))),
            );
            const remove = Array.from(
              new Set(
                request.remove.map((tag) => trimText(tag, TAG_TEXT_LIMIT)),
              ),
            );
            if (
              add.length > TAG_LIMIT_MAX ||
              remove.length > TAG_LIMIT_MAX ||
              add.some((tag) => !tag) ||
              remove.some((tag) => !tag) ||
              add.some((tag) => remove.includes(tag)) ||
              [...add, ...remove].some(isBuiltinStatusTag)
            ) {
              throw new MutationAuthorityExecutionError(
                "failed",
                "invalid_request",
                "validation",
                "refresh_and_retry_new_operation",
                { reason: "invalid_combination", operation: request.operation },
                "tag delta is invalid",
              );
            }
            const next = current
              .filter((tag) => !remove.includes(tag))
              .concat(add.filter((tag) => !current.includes(tag)))
              .sort();
            const changed =
              JSON.stringify([...current].sort()) !== JSON.stringify(next);
            if (changed)
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                return brokerMutationPrimitives.tag.update(item, next);
              });
            return withZoteroHostSlice(control, () => {
              const afterItem = requireItem(itemRef, "item");
              const after = canonicalItemVersion(afterItem);
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "item" as const, ref: itemRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: { item: canonicalMutationItemResult(afterItem) },
              };
            });
          }
          case "item.addRelated":
          case "item.removeRelated": {
            const preparedRelated = await withZoteroHostSlice(
              control,
              async () => {
                await beforeEffect?.("read");
                return prepareCanonicalRelatedMutation(
                  normalizeCanonicalRelatedMutationInput(request),
                );
              },
            );
            const { sourceRef, relatedRefs, source, related, before, current } =
              preparedRelated;
            const shouldBePresent =
              preparedRelated.operation === "item.addRelated";
            const relations = relatedRefs.map((relatedRef) => {
              const present = current.includes(relatedRef.key);
              const changed = present !== shouldBePresent;
              return {
                relatedRef,
                changed,
                outcome: shouldBePresent
                  ? changed
                    ? ("added" as const)
                    : ("already_present" as const)
                  : changed
                    ? ("removed" as const)
                    : ("already_absent" as const),
              };
            });
            const changed = relations.some((relation) => relation.changed);
            if (changed) {
              if (shouldBePresent)
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  return brokerMutationPrimitives.parent.addRelated(
                    source,
                    related,
                  );
                });
              else
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  return brokerMutationPrimitives.parent.removeRelated(
                    source,
                    related,
                  );
                });
            }
            return withZoteroHostSlice(control, () => {
              const afterItem = requireItem(sourceRef, "source item");
              const after = canonicalItemVersion(afterItem);
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "item" as const, ref: sourceRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: {
                  sourceRef,
                  relatedRefs,
                  relations: relations.map(({ relatedRef, outcome }) => ({
                    relatedRef,
                    outcome,
                  })),
                  sourceRevision: after.revision,
                },
              };
            });
          }
          case "collection.create": {
            const name = trimText(request.name, 1024);
            if (!name) {
              throw new MutationAuthorityExecutionError(
                "failed",
                "invalid_request",
                "validation",
                "retry_same_operation",
                {
                  reason: "invalid_value",
                  field: "name",
                  operation: request.operation,
                },
                "collection name is required",
              );
            }
            const initialMemberRefs = (request.initialMemberRefs || []).map(
              (ref) => canonicalItemRef(ref),
            );
            const { parent, libraryId, members, memberBefore } =
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("read");
                let parent: Zotero.Collection | null = null;
                let libraryId = normalizeLibraryId(undefined);
                if (request.placement.kind === "root") {
                  libraryId =
                    parsePositiveInteger(request.placement.libraryId) ||
                    libraryId;
                } else {
                  parent = resolveCollection(
                    canonicalCollectionRef(request.placement.parentRef),
                  );
                  if (!parent)
                    throw notFoundError(
                      "collection",
                      request.placement.parentRef,
                    );
                  libraryId = normalizeLibraryId((parent as any).libraryID);
                }
                const members = initialMemberRefs.length
                  ? resolveCollectionMembershipTargets(
                      request.operation,
                      normalizeCollectionMembershipRefs(
                        request.operation,
                        initialMemberRefs,
                        [],
                        { allowEmpty: true },
                      ).addRefs,
                      libraryId,
                    )
                  : [];
                const memberBefore = new Map(
                  members.map(({ ref, item }) => [
                    membershipRefIdentity(ref),
                    canonicalItemVersion(item),
                  ]),
                );
                return { parent, libraryId, members, memberBefore };
              });
            let created: Zotero.Collection | null = null;
            try {
              created = await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                return brokerMutationPrimitives.collection.create({
                  name,
                  libraryID: libraryId,
                });
              });
              if (parent) {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  return brokerMutationPrimitives.collection.update(created!, {
                    parentID: Number((parent as any).id),
                  });
                });
              }
              for (const { item, ref } of members) {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect", [{ kind: "item", ref }]);
                  await brokerMutationPrimitives.collection.add(item, created!);
                  beforeEffect?.markWritten([{ kind: "item", ref }]);
                });
              }
              const createdId = await withZoteroHostSlice(control, () =>
                Number((created as any).id),
              );
              for (const { ref } of members) {
                const confirmed = await withZoteroHostSlice(control, () =>
                  requireItem(ref, "initial member")
                    .getCollections()
                    .includes(createdId),
                );
                if (!confirmed) {
                  throw new MutationAuthorityExecutionError(
                    "unknown",
                    "execution_failed",
                    "verification",
                    "reconcile",
                    { phase: "verification", recovery: "reconcile" },
                    "initial collection membership could not be confirmed",
                    [{ kind: "item", ref }],
                  );
                }
              }
            } catch (error) {
              if (created) {
                try {
                  await withZoteroHostSlice(control, () =>
                    brokerMutationPrimitives.collection.delete(created!),
                  );
                } catch {
                  const ref = await withZoteroHostSlice(control, () => ({
                    libraryId,
                    key: trimText((created as any).key),
                  }));
                  throw new MutationAuthorityExecutionError(
                    "repair_required",
                    "execution_failed",
                    "compensation",
                    "manual_repair",
                    {
                      phase: "cleanup",
                      recovery: "manual_repair",
                      residualCount: 1,
                    },
                    error instanceof Error
                      ? error.message
                      : "collection create failed",
                    [{ kind: "collection", ref }],
                    [{ kind: "collection", ref }],
                  );
                }
              }
              throw error;
            }
            return withZoteroHostSlice(control, () => {
              const ref = { libraryId, key: trimText((created as any).key) };
              const after = canonicalCollectionVersion(created!);
              return {
                outcome: "committed" as const,
                changes: [
                  {
                    entity: { kind: "collection" as const, ref },
                    effect: "created" as const,
                    before: null,
                    after,
                  },
                  ...members.map(({ ref: memberRef }) => ({
                    entity: { kind: "item" as const, ref: memberRef },
                    effect: "updated" as const,
                    before: memberBefore.get(membershipRefIdentity(memberRef))!,
                    after: canonicalItemVersion(
                      requireItem(memberRef, "initial member"),
                    ),
                  })),
                ],
                result: {
                  collection: canonicalMutationCollectionResult(created!),
                },
              };
            });
          }
          case "collection.update": {
            const collectionRef = canonicalCollectionRef(request.collectionRef);
            const { collection, before, patch, changed } =
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("read");
                const collection = resolveCollection(collectionRef);
                if (!collection)
                  throw notFoundError("collection", collectionRef);
                const before = canonicalCollectionVersion(collection);
                const patch: { name?: string; parentID?: number | null } = {};
                if (request.patch.name !== undefined)
                  patch.name = trimText(request.patch.name, 1024);
                if (request.patch.parentRef !== undefined) {
                  if (request.patch.parentRef === null) patch.parentID = null;
                  else {
                    const parent = assertCollectionPlacementTarget(
                      request.operation,
                      collection,
                      collectionRef,
                      canonicalCollectionRef(request.patch.parentRef),
                    );
                    patch.parentID = Number((parent as any).id);
                  }
                }
                const dto = serializeCollection(collection);
                const changed =
                  (patch.name !== undefined && patch.name !== dto.name) ||
                  (patch.parentID !== undefined &&
                    patch.parentID !== Number(dto.parentId || 0));
                return { collection, before, patch, changed };
              });
            if (changed)
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                return brokerMutationPrimitives.collection.update(
                  collection,
                  patch,
                );
              });
            return withZoteroHostSlice(control, () => {
              const afterCollection = resolveCollection(collectionRef)!;
              const after = canonicalCollectionVersion(afterCollection);
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "collection" as const, ref: collectionRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: {
                  collection:
                    canonicalMutationCollectionResult(afterCollection),
                },
              };
            });
          }
          case "collection.updateMembership": {
            const collectionRef = canonicalCollectionRef(request.collectionRef);
            const refIdentity = membershipRefIdentity;
            const { addRefs, removeRefs } = normalizeCollectionMembershipRefs(
              request.operation,
              request.add,
              request.remove,
            );
            const {
              collection,
              before,
              collectionId,
              itemBefore,
              additions,
              removals,
            } = await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("read");
              const collection = resolveCollection(collectionRef);
              if (!collection) throw notFoundError("collection", collectionRef);
              const before = canonicalCollectionVersion(collection);
              const collectionId = Number((collection as { id?: unknown }).id);
              const targets = resolveCollectionMembershipTargets(
                request.operation,
                [...addRefs, ...removeRefs],
                collectionRef.libraryId,
              );
              const itemBefore = new Map(
                targets.map(({ ref, item }) => [
                  refIdentity(ref),
                  canonicalItemVersion(item),
                ]),
              );
              const additions = targets.filter(
                ({ ref, item }) =>
                  addRefs.some(
                    (candidate) => refIdentity(candidate) === refIdentity(ref),
                  ) && !item.getCollections().includes(collectionId),
              );
              const removals = targets.filter(
                ({ ref, item }) =>
                  removeRefs.some(
                    (candidate) => refIdentity(candidate) === refIdentity(ref),
                  ) && item.getCollections().includes(collectionId),
              );
              return {
                collection,
                before,
                collectionId,
                itemBefore,
                additions,
                removals,
              };
            });
            const addedRefs: typeof addRefs = [];
            const removedRefs: typeof removeRefs = [];
            const applied: Array<{
              kind: "add" | "remove";
              ref: ZoteroHostItemRefInput;
              item: Zotero.Item;
            }> = [];
            try {
              for (const { ref, item } of additions) {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect", [
                    { kind: "item", ref },
                    { kind: "collection", ref: collectionRef },
                  ]);
                  await brokerMutationPrimitives.collection.add(
                    item,
                    collection,
                  );
                  beforeEffect?.markWritten([
                    { kind: "collection", ref: collectionRef },
                    { kind: "item", ref },
                  ]);
                });
                applied.push({ kind: "add", ref, item });
                addedRefs.push(ref);
              }
              for (const { ref, item } of removals) {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect", [
                    { kind: "item", ref },
                    { kind: "collection", ref: collectionRef },
                  ]);
                  await brokerMutationPrimitives.collection.remove(
                    item,
                    collection,
                  );
                  beforeEffect?.markWritten([
                    { kind: "collection", ref: collectionRef },
                    { kind: "item", ref },
                  ]);
                });
                applied.push({ kind: "remove", ref, item });
                removedRefs.push(ref);
              }
            } catch (primary) {
              const residualRefs: MutationEntityRef[] = [];
              for (const entry of [...applied].reverse()) {
                try {
                  if (entry.kind === "add") {
                    await withZoteroHostSlice(control, () =>
                      brokerMutationPrimitives.collection.remove(
                        entry.item,
                        collection,
                      ),
                    );
                  } else {
                    await withZoteroHostSlice(control, () =>
                      brokerMutationPrimitives.collection.add(
                        entry.item,
                        collection,
                      ),
                    );
                  }
                } catch {
                  residualRefs.push({ kind: "item", ref: entry.ref });
                }
              }
              throw new MutationAuthorityExecutionError(
                residualRefs.length ? "repair_required" : "failed",
                "execution_failed",
                "compensation",
                residualRefs.length ? "manual_repair" : "retry_same_operation",
                {
                  phase: "cleanup",
                  recovery: residualRefs.length
                    ? "manual_repair"
                    : "retry_same_operation",
                  affectedCount: applied.length,
                  residualCount: residualRefs.length,
                },
                primary instanceof Error
                  ? primary.message
                  : "collection membership update failed",
                applied.map((entry) => ({ kind: "item", ref: entry.ref })),
                residualRefs,
              );
            }
            const changed = addedRefs.length + removedRefs.length > 0;
            for (const { ref } of additions) {
              const confirmed = await withZoteroHostSlice(control, () =>
                requireItem(ref, "member item")
                  .getCollections()
                  .includes(collectionId),
              );
              if (!confirmed) {
                throw new MutationAuthorityExecutionError(
                  "unknown",
                  "execution_failed",
                  "verification",
                  "reconcile",
                  { phase: "verification", recovery: "reconcile" },
                  "added collection membership could not be confirmed",
                  [{ kind: "item", ref }],
                );
              }
            }
            for (const { ref } of removals) {
              const confirmed = await withZoteroHostSlice(control, () =>
                requireItem(ref, "member item")
                  .getCollections()
                  .includes(collectionId),
              );
              if (confirmed) {
                throw new MutationAuthorityExecutionError(
                  "unknown",
                  "execution_failed",
                  "verification",
                  "reconcile",
                  { phase: "verification", recovery: "reconcile" },
                  "removed collection membership could not be confirmed",
                  [{ kind: "item", ref }],
                );
              }
            }
            const final = await withZoteroHostSlice(control, () => {
              const afterCollection = resolveCollection(collectionRef);
              if (!afterCollection) {
                throw new MutationAuthorityExecutionError(
                  "unknown",
                  "execution_failed",
                  "verification",
                  "reconcile",
                  { phase: "verification", recovery: "reconcile" },
                  "collection disappeared during membership verification",
                );
              }
              const after = canonicalCollectionVersion(afterCollection);
              const itemAfter = new Map(
                [...addedRefs, ...removedRefs].map((ref) => [
                  refIdentity(ref),
                  canonicalItemVersion(requireItem(ref, "member item")),
                ]),
              );
              return {
                after,
                itemAfter,
                collection: canonicalMutationCollectionResult(afterCollection),
              };
            });
            const changedItems = [...addedRefs, ...removedRefs];
            const changes: MutationChangeDto[] = [
              {
                entity: { kind: "collection", ref: collectionRef },
                effect: changed ? "updated" : "unchanged",
                before,
                after: final.after,
              },
              ...changedItems.map((ref) => ({
                entity: { kind: "item" as const, ref },
                effect: "updated" as const,
                before: itemBefore.get(refIdentity(ref)) || null,
                after: final.itemAfter.get(refIdentity(ref))!,
              })),
            ];
            return {
              outcome: changed ? "committed" : "unchanged",
              changes,
              result: {
                collection: final.collection,
                addedRefs,
                removedRefs,
              },
            };
          }
          default:
            throw capabilityError(
              "unsupported_operation",
              "mutation operation is unsupported",
              { memberOrOperation: request.operation },
            );
        }
      },
    })) as MutationExecutionResult<JsonObject>;
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError)
      throw mutationAdmissionError(error);
    throw error;
  }
}

async function executeDestructiveCanonicalMutation(
  request:
    | Extract<MutationExecuteRequest, { operation: "item.remove" }>
    | Extract<MutationExecuteRequest, { operation: "collection.remove" }>,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  semanticInput?: JsonValue,
): Promise<MutationExecutionResult<JsonObject>> {
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: request.operation,
    });
  }
  const previewRequest =
    request.operation === "item.remove"
      ? {
          operation: "item.remove" as const,
          itemRef: canonicalItemRef(request.itemRef),
          disposition: "permanent" as const,
          childPolicy: request.childPolicy,
        }
      : {
          operation: "collection.remove" as const,
          collectionRef: canonicalCollectionRef(request.collectionRef),
          childPolicy: request.childPolicy,
        };
  let prepared: LegacyDestructivePreparedMutation | null = null;
  try {
    return (await executeReservedMutation<object>({
      scope,
      operationId,
      operation: request.operation,
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        prepared = await withZoteroHostSlice(control, () =>
          prepareLegacyDestructiveMutation(previewRequest, scope),
        );
        await withZoteroHostSlice(control, () =>
          revalidateLegacyDestructiveMutation(prepared!, previewRequest, scope),
        );
      },
      async execute() {
        if (!prepared) throw preparedMutationStaleError();
        if (request.operation === "item.remove") {
          if (request.disposition !== "permanent") {
            throw new MutationAuthorityExecutionError(
              "failed",
              "invalid_request",
              "validation",
              "refresh_and_retry_new_operation",
              { reason: "invalid_combination", operation: request.operation },
              "destructive execution requires permanent disposition",
            );
          }
          const plan = prepared.plan as MutationPlanByOperation["item.remove"];
          if (
            request.childPolicy === "reject_if_present" &&
            plan.children.length
          ) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "conflict",
              "read",
              "refresh_and_retry_new_operation",
              { reason: "ambiguous_state", kind: "item" },
              "item has children and childPolicy rejects removal",
            );
          }
          const targetRefs = [
            ...plan.children.map((entry) => entry.ref),
            plan.itemRef,
          ];
          const beforeVersions = new Map(
            prepared.observations
              .filter((entry) => entry.entity.kind === "item")
              .map((entry) => [entry.entity.ref.key, entry.version]),
          );
          const deleted: typeof targetRefs = [];
          try {
            for (const ref of targetRefs) {
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                const item = requireItem(ref, "removal target");
                await brokerMutationPrimitives.item.remove(item);
                beforeEffect?.markRemoved([{ kind: "item", ref }]);
                beforeEffect?.markWritten(
                  targetRefs
                    .filter(
                      (candidate) =>
                        mutationObservationEntityKey({
                          kind: "item",
                          ref: candidate,
                        }) !==
                        mutationObservationEntityKey({ kind: "item", ref }),
                    )
                    .map((candidate) => ({
                      kind: "item" as const,
                      ref: candidate,
                    })),
                );
              });
              deleted.push(ref);
            }
          } catch (error) {
            const remaining = targetRefs.filter(
              (ref) => !deleted.some((entry) => entry.key === ref.key),
            );
            throw new MutationAuthorityExecutionError(
              deleted.length ? "repair_required" : "failed",
              "execution_failed",
              "commit",
              deleted.length ? "manual_repair" : "retry_same_operation",
              {
                phase: "commit",
                recovery: deleted.length
                  ? "manual_repair"
                  : "retry_same_operation",
                affectedCount: deleted.length,
                residualCount: remaining.length,
              },
              error instanceof Error ? error.message : "item removal failed",
              deleted.map((ref) => ({ kind: "item" as const, ref })),
              remaining.map((ref) => ({ kind: "item" as const, ref })),
            );
          }
          const changes: MutationChangeDto[] = targetRefs.map((ref) => ({
            entity: { kind: "item", ref },
            effect: "deleted",
            before: beforeVersions.get(ref.key) || null,
            after: {
              revision: hashSynthesisContractCanonicalJson({
                ref,
                state: "deleted",
                operationId,
              }),
              state: "deleted",
            },
          }));
          return {
            outcome: "committed",
            changes,
            result: { itemRef: plan.itemRef, outcome: "permanently_deleted" },
          };
        }

        const plan =
          prepared.plan as MutationPlanByOperation["collection.remove"];
        const target = plan.deletedCollections[0];
        if (!target) {
          throw new MutationAuthorityExecutionError(
            "failed",
            "conflict",
            "read",
            "refresh_and_retry_new_operation",
            { reason: "revision_mismatch", kind: "collection" },
            "collection removal revision no longer matches preview",
          );
        }
        if (
          request.childPolicy === "reject_if_present" &&
          plan.deletedCollections.length > 1
        ) {
          throw new MutationAuthorityExecutionError(
            "failed",
            "conflict",
            "read",
            "refresh_and_retry_new_operation",
            { reason: "ambiguous_state", kind: "collection" },
            "collection has descendants and childPolicy rejects removal",
          );
        }
        const itemBefore = new Map(
          prepared.observations
            .filter((entry) => entry.entity.kind === "item")
            .map((entry) => [entry.entity.ref.key, entry.version]),
        );
        try {
          for (const membership of plan.detachedMemberships) {
            await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              const item = requireItem(membership.itemRef, "collection member");
              const collection = resolveCollection(membership.collectionRef);
              if (!collection) return;
              await brokerMutationPrimitives.collection.remove(
                item,
                collection,
              );
              beforeEffect?.markWritten([
                { kind: "item", ref: membership.itemRef },
                { kind: "collection", ref: membership.collectionRef },
              ]);
            });
          }
          for (const entry of [...plan.deletedCollections].reverse()) {
            await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              const collection = resolveCollection(entry.ref);
              if (!collection) return;
              await brokerMutationPrimitives.collection.delete(collection);
              beforeEffect?.markRemoved([
                { kind: "collection", ref: entry.ref },
              ]);
              beforeEffect?.markWritten(
                plan.deletedCollections
                  .filter(
                    (candidate) =>
                      mutationObservationEntityKey({
                        kind: "collection",
                        ref: candidate.ref,
                      }) !==
                      mutationObservationEntityKey({
                        kind: "collection",
                        ref: entry.ref,
                      }),
                  )
                  .map((candidate) => ({
                    kind: "collection" as const,
                    ref: candidate.ref,
                  })),
              );
            });
          }
        } catch (error) {
          throw new MutationAuthorityExecutionError(
            "repair_required",
            "execution_failed",
            "commit",
            "manual_repair",
            {
              phase: "commit",
              recovery: "manual_repair",
              residualCount: plan.deletedCollections.length,
            },
            error instanceof Error
              ? error.message
              : "collection removal failed",
            [],
            plan.deletedCollections.map((entry) => ({
              kind: "collection" as const,
              ref: entry.ref,
            })),
          );
        }
        const detachedItems = await withZoteroHostSlice(
          control,
          () =>
            new Map(
              plan.detachedMemberships.map((entry) => [
                entry.itemRef.key,
                canonicalItemVersion(
                  requireItem(entry.itemRef, "detached member"),
                ),
              ]),
            ),
        );
        const changes: MutationChangeDto[] = [
          ...plan.deletedCollections.map((entry) => ({
            entity: { kind: "collection" as const, ref: entry.ref },
            effect: "deleted" as const,
            before: { revision: entry.revision, state: "active" as const },
            after: {
              revision: hashSynthesisContractCanonicalJson({
                ref: entry.ref,
                state: "deleted",
                operationId,
              }),
              state: "deleted" as const,
            },
          })),
          ...Array.from(
            new Map(
              plan.detachedMemberships.map((entry) => [
                entry.itemRef.key,
                entry.itemRef,
              ]),
            ).values(),
          ).map((ref) => {
            return {
              entity: { kind: "item" as const, ref },
              effect: "updated" as const,
              before: itemBefore.get(ref.key) || null,
              after: detachedItems.get(ref.key)!,
            };
          }),
        ];
        return {
          outcome: "committed",
          changes,
          result: { removedRef: plan.collectionRef },
        };
      },
    })) as MutationExecutionResult<JsonObject>;
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError)
      throw mutationAdmissionError(error);
    throw error;
  }
}

const CANONICAL_MUTATION_OPERATIONS: ReadonlySet<string> = new Set([
  "item.create",
  "item.updateMetadata",
  "item.changeType",
  "item.remove",
  "item.updateTags",
  "item.addRelated",
  "item.removeRelated",
  "collection.create",
  "collection.update",
  "collection.updateMembership",
  "collection.remove",
  "notes.create",
  "notes.updateContent",
  "notes.remove",
  "notes.upsertPayload",
  "attachments.create",
  "attachments.updateMetadata",
  "attachments.replaceFile",
  "attachments.move",
  "attachments.remove",
  "statusTags.transition",
  "trash.setItemsState",
  "literature.ingest",
  "managed_note.write_custom",
  "managed_note.write_conversation",
  "literature_artifact.upsert_digest",
  "literature_artifact.upsert_references",
  "literature_artifact.upsert_citation_analysis",
  "literature_artifact.upsert_score",
]);

type CanonicalMutationEffectOptions = Readonly<{
  attachmentPrimitives?: ZoteroHostAttachmentMutationPrimitives;
  beforeEffect?: CanonicalMutationEffectGuard;
  trashPrepared?: PreparedHostTrashMutation;
  ingestPrepared?: CanonicalLiteratureIngestPrepared;
  semanticInput?: JsonValue;
}>;

type CanonicalMutationEffectGuard = ((
  phase: "read" | "effect",
  entities?: readonly MutationEntityRef[],
) => Promise<void>) & {
  markWritten(entities: readonly MutationEntityRef[]): void;
  markRemoved(entities: readonly MutationEntityRef[]): void;
};

type ManagedSemanticOperation =
  | "managed_note.write_custom"
  | "managed_note.write_conversation"
  | "literature_artifact.upsert_digest"
  | "literature_artifact.upsert_references"
  | "literature_artifact.upsert_citation_analysis"
  | "literature_artifact.upsert_score";

type ManagedSemanticRequest = Extract<
  MutationExecuteRequest,
  { operation: ManagedSemanticOperation }
>;

type ManagedSemanticPrepared = Readonly<{
  operation: ManagedSemanticOperation;
  kind: ManagedNoteKind;
  parentRef?: ZoteroHostItemRefInput;
  target?: ManagedNoteWriteRequestDto["target"];
  title: string;
  content: string;
  payload: LogicalNotePayloadDto;
  publicPayload: JsonValue;
  referencesBasis?: string;
  dependentStale?: boolean;
}>;

function isManagedSemanticOperation(
  operation: unknown,
): operation is ManagedSemanticOperation {
  return (
    operation === "managed_note.write_custom" ||
    operation === "managed_note.write_conversation" ||
    operation === "literature_artifact.upsert_digest" ||
    operation === "literature_artifact.upsert_references" ||
    operation === "literature_artifact.upsert_citation_analysis" ||
    operation === "literature_artifact.upsert_score"
  );
}

function managedKindForOperation(
  operation: ManagedSemanticOperation,
): ManagedNoteKind {
  switch (operation) {
    case "managed_note.write_custom":
      return "custom";
    case "managed_note.write_conversation":
      return "conversation-note";
    case "literature_artifact.upsert_digest":
      return "digest";
    case "literature_artifact.upsert_references":
      return "references";
    case "literature_artifact.upsert_citation_analysis":
      return "citation-analysis";
    case "literature_artifact.upsert_score":
      return "literature-score";
  }
}

function managedErrorDetails(error: ManagedNoteOwnerError) {
  const raw = error.details;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      phase: "read",
      recovery: error.retryable
        ? "retry_same_operation"
        : "refresh_and_retry_new_operation",
    } as WorkflowHostErrorDetailsByCode["execution_failed"];
  }
  const value = raw as Record<string, unknown>;
  const phases = new Set([
    "validation",
    "read",
    "staging",
    "write",
    "commit",
    "verification",
    "cleanup",
    "adapter",
  ]);
  const recoveries = new Set([
    "none",
    "retry_same_operation",
    "refresh_and_retry_new_operation",
    "reconcile",
    "manual_repair",
  ]);
  const phase = phases.has(String(value.phase)) ? String(value.phase) : "read";
  const recovery = recoveries.has(String(value.recovery))
    ? String(value.recovery)
    : error.retryable
      ? "retry_same_operation"
      : "refresh_and_retry_new_operation";
  const details: WorkflowHostErrorDetailsByCode["execution_failed"] = {
    phase: phase as WorkflowHostErrorDetailsByCode["execution_failed"]["phase"],
    recovery:
      recovery as WorkflowHostErrorDetailsByCode["execution_failed"]["recovery"],
  };
  if (
    Number.isSafeInteger(value.affectedCount) &&
    Number(value.affectedCount) >= 0
  ) {
    details.affectedCount = Number(value.affectedCount);
  }
  if (
    Number.isSafeInteger(value.residualCount) &&
    Number(value.residualCount) >= 0
  ) {
    details.residualCount = Number(value.residualCount);
  }
  return details;
}

function mapManagedOwnerError(error: unknown): never {
  if (!(error instanceof ManagedNoteOwnerError)) throw error;
  if (error.code === "invalid_request") {
    throw capabilityError(
      "invalid_request",
      error.message,
      (error.details || {
        reason: "invalid_value",
      }) as WorkflowHostErrorDetailsByCode["invalid_request"],
      error.retryable,
    );
  }
  if (error.code === "invalid_ref") {
    throw capabilityError(
      "invalid_ref",
      error.message,
      (error.details || {
        kind: "note",
        reason: "invalid_shape",
      }) as WorkflowHostErrorDetailsByCode["invalid_ref"],
      error.retryable,
    );
  }
  if (error.code === "not_found") {
    throw capabilityError(
      "not_found",
      error.message,
      (error.details || {
        kind: "note",
      }) as WorkflowHostErrorDetailsByCode["not_found"],
      error.retryable,
    );
  }
  if (error.code === "resource_limited") {
    throw capabilityError(
      "resource_limited",
      error.message,
      (error.details || {
        resource: "bytes",
        limit: NOTE_PAYLOAD_MAX_BYTES,
      }) as WorkflowHostErrorDetailsByCode["resource_limited"],
      error.retryable,
    );
  }
  if (error.code === "conflict") {
    throw capabilityError(
      "conflict",
      error.message,
      (error.details || {
        reason: "ambiguous_state",
        kind: "note",
      }) as WorkflowHostErrorDetailsByCode["conflict"],
      error.retryable,
    );
  }
  throw capabilityError(
    "execution_failed",
    error.message,
    managedErrorDetails(error),
    error.retryable,
  );
}

function normalizeLiteratureScore(value: unknown): LiteratureScoreArtifact {
  assertWorkflowHostStrictJsonValue(value as JsonValue);
  const validated = validateLiteratureScoreArtifact(value);
  if (!validated.ok) {
    throw capabilityError("invalid_request", "literature score is invalid", {
      reason: "invalid_schema",
      field: "score",
    });
  }
  return validated.value;
}

function normalizeManagedSemanticRequest(
  request: ManagedSemanticRequest,
): ManagedSemanticPrepared {
  const operation = request.operation;
  const kind = managedKindForOperation(operation);
  if (
    operation === "managed_note.write_custom" ||
    operation === "managed_note.write_conversation"
  ) {
    const content = managedMarkdownPayload(
      kind as "custom" | "conversation-note",
      request.content.title,
      request.content.markdown,
    );
    const parentRef =
      request.target.kind === "create"
        ? canonicalItemRef(request.target.parentRef)
        : undefined;
    return {
      operation,
      kind,
      ...(parentRef ? { parentRef } : {}),
      target: request.target,
      title: content.title,
      content: content.content,
      payload: content.payload,
      publicPayload: { title: content.title, markdown: content.markdown },
    };
  }
  const parentRef = canonicalItemRef(request.parentRef);
  if (operation === "literature_artifact.upsert_digest") {
    const markdown = String(request.markdown || "");
    if (!markdown.trim()) {
      throw capabilityError("invalid_request", "digest markdown is empty", {
        reason: "invalid_value",
        field: "markdown",
        operation,
      });
    }
    const publicPayload = { markdown } as JsonValue;
    const artifactKind = kind as Exclude<
      ManagedNoteKind,
      "custom" | "conversation-note"
    >;
    const content = managedArtifactContent(
      artifactKind,
      managedArtifactTitle(artifactKind),
      publicPayload,
    );
    return {
      operation,
      kind,
      parentRef,
      title: managedArtifactTitle(artifactKind),
      content: content.content,
      payload: content.payload,
      publicPayload,
    };
  }
  if (operation === "literature_artifact.upsert_references") {
    const validated = validateSourceReferenceArtifact(request.references);
    if (!validated.ok) {
      throw capabilityError(
        "invalid_request",
        "references artifact is invalid",
        {
          reason: "invalid_value",
          field: "references",
          operation,
        },
      );
    }
    const publicPayload = validated.value as unknown as JsonValue;
    const artifactKind = kind as Exclude<
      ManagedNoteKind,
      "custom" | "conversation-note"
    >;
    const content = managedArtifactContent(
      artifactKind,
      managedArtifactTitle(artifactKind),
      publicPayload,
    );
    return {
      operation,
      kind,
      parentRef,
      title: managedArtifactTitle(artifactKind),
      content: content.content,
      payload: content.payload,
      publicPayload,
    };
  }
  if (operation === "literature_artifact.upsert_citation_analysis") {
    const validated = validateCitationAnalysisArtifact(
      request.citationAnalysis,
    );
    if (!validated.ok) {
      throw capabilityError(
        "invalid_request",
        "citation analysis artifact is invalid",
        {
          reason: "invalid_value",
          field: "citationAnalysis",
          operation,
        },
      );
    }
    const publicPayload = validated.value as unknown as JsonValue;
    const artifactKind = kind as Exclude<
      ManagedNoteKind,
      "custom" | "conversation-note"
    >;
    const content = managedArtifactContent(
      artifactKind,
      managedArtifactTitle(artifactKind),
      publicPayload,
    );
    return {
      operation,
      kind,
      parentRef,
      title: managedArtifactTitle(artifactKind),
      content: content.content,
      payload: content.payload,
      publicPayload,
    };
  }
  const score = normalizeLiteratureScore(request.score);
  const publicPayload = score as unknown as JsonValue;
  const artifactKind = kind as Exclude<
    ManagedNoteKind,
    "custom" | "conversation-note"
  >;
  const content = managedArtifactContent(
    artifactKind,
    managedArtifactTitle(artifactKind),
    publicPayload,
  );
  return {
    operation,
    kind,
    parentRef,
    title: managedArtifactTitle(artifactKind),
    content: content.content,
    payload: content.payload,
    publicPayload,
  };
}

function managedAuthoringValueObject(
  value: JsonValue,
): Record<string, JsonValue> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, JsonValue>)
    : null;
}

/**
 * Broker-owned normalization for the reviewed semantic managed-artifact
 * authoring tools. The caller passes the current canonical artifact fields
 * without an artifact schema or stored basis; this returns the complete
 * versioned canonical artifact plus the Source Reference IDs the Broker
 * generated for entries that arrived without one. Generated IDs are supplied
 * back on approval continuations and reused in missing-entry order; explicit
 * IDs must already belong to the parent's current References artifact.
 */
async function normalizeManagedArtifactAuthoring(args: {
  operation: ZoteroHostManagedAuthoringOperation;
  parentRef: ZoteroHostItemRefInput;
  value: JsonValue;
  generatedSourceReferenceIds?: readonly string[];
  control?: WorkflowCallControl;
}): Promise<ZoteroHostManagedAuthoringResult> {
  const operation = args.operation;
  const parentRef = canonicalItemRef(args.parentRef);
  const invalid = (field: string): never => {
    throw capabilityError(
      "invalid_request",
      "managed artifact authoring value is invalid",
      { reason: "invalid_value", field, operation },
    );
  };
  if (operation === "literature_artifact.upsert_references") {
    const value = managedAuthoringValueObject(args.value);
    const rawReferences = value?.references;
    if (!Array.isArray(rawReferences) || rawReferences.length === 0) {
      return invalid("references");
    }
    const current = await managedSingleton(
      parentRef,
      "references",
      args.control,
    );
    const retained = new Set<string>();
    if (current.inspection?.kind === "managed") {
      const stored = validateSourceReferenceArtifact(
        current.inspection.payload,
      );
      if (stored.ok) {
        for (const reference of stored.value.references) {
          retained.add(reference.sourceReferenceId);
        }
      }
    }
    const supplied = (args.generatedSourceReferenceIds || []).filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
    let suppliedCursor = 0;
    const generatedSourceReferenceIds: string[] = [];
    const seen = new Set<string>();
    const references = rawReferences.map((rawReference) => {
      const reference = managedAuthoringValueObject(rawReference);
      if (!reference) return invalid("references");
      const explicit = reference.sourceReferenceId;
      let sourceReferenceId: string;
      if (typeof explicit === "string" && explicit.length > 0) {
        sourceReferenceId = explicit;
        if (!retained.has(sourceReferenceId)) {
          throw capabilityError(
            "invalid_request",
            "retained source reference is unknown to the parent artifact",
            {
              reason: "invalid_value",
              field: "references.sourceReferenceId",
              operation,
            },
          );
        }
      } else if (explicit === undefined || explicit === null) {
        sourceReferenceId =
          supplied[suppliedCursor] ?? generateSourceReferenceId();
        suppliedCursor += 1;
        generatedSourceReferenceIds.push(sourceReferenceId);
      } else {
        return invalid("references.sourceReferenceId");
      }
      if (seen.has(sourceReferenceId)) {
        throw capabilityError(
          "invalid_request",
          "source reference IDs must be unique",
          {
            reason: "duplicate_value",
            field: "references.sourceReferenceId",
            operation,
          },
        );
      }
      seen.add(sourceReferenceId);
      return { ...reference, sourceReferenceId } as JsonValue;
    });
    const validated = validateSourceReferenceArtifact({
      schema: SOURCE_REFERENCE_ARTIFACT_SCHEMA,
      references,
    } as unknown as JsonValue);
    if (!validated.ok) return invalid("references");
    return {
      value: validated.value as unknown as JsonValue,
      generatedSourceReferenceIds,
    };
  }
  if (operation === "literature_artifact.upsert_citation_analysis") {
    const value = managedAuthoringValueObject(args.value);
    if (!value) return invalid("citationAnalysis");
    const { schema: _schema, referencesBasis: _basis, ...canonical } = value;
    const validated = validateCitationAnalysisArtifact({
      schema: CITATION_ANALYSIS_ARTIFACT_SCHEMA,
      ...canonical,
    });
    if (!validated.ok) return invalid("citationAnalysis");
    const current = await managedSingleton(
      parentRef,
      "references",
      args.control,
    );
    if (current.inspection?.kind !== "managed") {
      throw capabilityError(
        "conflict",
        "citation analysis requires references",
        { reason: "basis_mismatch", kind: "note" },
      );
    }
    const stored = validateSourceReferenceArtifact(current.inspection.payload);
    if (!stored.ok) {
      throw capabilityError(
        "invalid_request",
        "stored references artifact is invalid",
        { reason: "invalid_schema", field: "references", operation },
      );
    }
    const against = validateCitationAgainstReferences(
      validated.value,
      stored.value,
    );
    if (!against.ok) {
      throw capabilityError(
        "conflict",
        "citation analysis references are stale",
        { reason: "basis_mismatch", kind: "note" },
      );
    }
    return {
      value: validated.value as unknown as JsonValue,
      generatedSourceReferenceIds: [],
    };
  }
  const value = managedAuthoringValueObject(args.value);
  if (!value) return invalid("score");
  const { schema: _schema, ...canonical } = value;
  const validated = validateLiteratureScoreArtifact({
    schema:
      "literature_classification" in canonical
        ? LITERATURE_SCORE_V2_SCHEMA
        : LITERATURE_SCORE_SCHEMA,
    ...canonical,
  });
  if (!validated.ok) return invalid("score");
  return {
    value: validated.value as unknown as JsonValue,
    generatedSourceReferenceIds: [],
  };
}

type AnalysisArtifactReplacement = {
  ref: ZoteroHostItemRefInput;
  revision: string;
};

async function managedChildNotes(
  parent: Zotero.Item,
  kind: ManagedNoteKind,
  control?: WorkflowCallControl,
  unavailable?: "skip" | "replace",
) {
  const ids = await withZoteroHostSlice(control, () =>
    getChildItemIds(parent, "getNotes"),
  );
  if (ids.length > 100) {
    throw capabilityError(
      "resource_limited",
      "managed note scan is too large",
      {
        resource: "items",
        limit: 100,
        observed: ids.length,
      },
    );
  }
  const notes: Array<{
    note: Zotero.Item;
    inspection: Awaited<ReturnType<typeof inspectManagedNote>> | null;
    replacement?: AnalysisArtifactReplacement;
  }> = [];
  for (const id of ids) {
    const note = await withZoteroHostSlice(control, () =>
      resolveZotero().Items.get(id),
    );
    if (!note?.isNote?.()) continue;
    const kindHint = await withZoteroHostSlice(control, () =>
      managedNoteKindHint(note.getNote?.()),
    );
    if (kindHint && kindHint !== kind) continue;
    try {
      const inspection = await inspectManagedNote(note, {
        runNativeSlice: (run) => withZoteroHostSlice(control, run),
        checkCanceled: () => throwIfWorkflowCallCanceled(control),
      });
      notes.push({ note, inspection });
    } catch (error) {
      const issue = unavailable && managedNoteReadIssue(error);
      if (!issue) throw error;
      if (unavailable !== "replace") continue;
      const rejectedKind = issue.noteKind || kindHint;
      if (rejectedKind !== kind) continue;
      const replacement =
        issue.noteKind === kind &&
        (issue.code === "invalid_artifact" ||
          issue.code === "legacy_artifact_requires_migration")
          ? await withZoteroHostSlice(control, () => ({
              ref: canonicalItemRef(note),
              revision: canonicalNoteVersion(note).revision,
            }))
          : undefined;
      notes.push({ note, inspection: null, replacement });
    }
  }
  return notes;
}

async function managedSingleton(
  parentRef: ZoteroHostItemRefInput,
  kind: ManagedNoteKind,
  control?: WorkflowCallControl,
  unavailable?: "skip" | "replace",
) {
  const parent = await withZoteroHostSlice(control, () =>
    requireItem(parentRef, "artifact parent"),
  );
  if (parent.isNote?.() || parent.isAttachment?.() || parent.isAnnotation?.()) {
    throw invalidRefError(
      "item",
      "wrong_kind",
      "artifact parent must be a regular item",
    );
  }
  const children = await managedChildNotes(parent, kind, control, unavailable);
  const matches = children.filter(
    ({ inspection }) =>
      inspection?.kind === "managed" && inspection.noteKind === kind,
  );
  if (matches.length > 1) {
    throw capabilityError("conflict", "managed artifact is ambiguous", {
      reason: "ambiguous_state",
      kind: "note",
    });
  }
  let replacement: AnalysisArtifactReplacement | undefined;
  if (unavailable === "replace" && matches.length === 0) {
    const rejected = children.filter((child) => child.inspection === null);
    if (rejected.length > 1 || (rejected.length && !rejected[0].replacement)) {
      throw capabilityError(
        "conflict",
        "Analysis replacement target is ambiguous",
        {
          reason: "ambiguous_state",
          kind: "note",
        },
      );
    }
    replacement = rejected[0]?.replacement;
  }
  return {
    parent,
    note: matches[0]?.note || null,
    inspection: matches[0]?.inspection || null,
    replacement,
  };
}

async function preflightManagedSemanticRequest(
  request: ManagedSemanticRequest,
  prepared: ManagedSemanticPrepared,
  control?: WorkflowCallControl,
) {
  if (prepared.target?.kind === "create") {
    const parent = await withZoteroHostSlice(control, () => {
      const parent = requireItem(prepared.parentRef, "note parent");
      if (
        parent.isNote?.() ||
        parent.isAttachment?.() ||
        parent.isAnnotation?.()
      ) {
        throw invalidRefError(
          "item",
          "wrong_kind",
          "note parent must be a regular item",
        );
      }
      return parent;
    });
    assertManagedPayloadImageBudget({
      payload: prepared.payload,
      parentId: parent.id,
    });
    return;
  }
  const target = prepared.target;
  if (target?.kind === "update") {
    const note = await withZoteroHostSlice(control, () =>
      requireNote(target.noteRef),
    );
    assertManagedPayloadImageBudget({
      payload: prepared.payload,
      noteId: note.id,
      noteKey: note.key,
      parentId:
        (note as unknown as { parentID?: unknown; parentItemID?: unknown })
          .parentID ||
        (note as unknown as { parentItemID?: unknown }).parentItemID ||
        null,
    });
    const inspection = await inspectManagedNote(note, {
      runNativeSlice: (run) => withZoteroHostSlice(control, run),
      checkCanceled: () => throwIfWorkflowCallCanceled(control),
    });
    if (
      inspection.kind !== "managed" ||
      inspection.noteKind !== prepared.kind
    ) {
      throw capabilityError(
        "conflict",
        "managed note kind does not match the writer",
        {
          reason: "ambiguous_state",
          kind: "note",
        },
      );
    }
    return;
  }
  const singleton = await managedSingleton(
    prepared.parentRef!,
    prepared.kind,
    control,
  );
  assertManagedPayloadImageBudget({
    payload: prepared.payload,
    noteId: singleton.note?.id,
    noteKey: singleton.note?.key,
    parentId: singleton.parent.id,
  });
  if (prepared.kind === "citation-analysis") {
    const references = await managedSingleton(
      prepared.parentRef!,
      "references",
      control,
    );
    if (!references.inspection || references.inspection.kind !== "managed") {
      throw capabilityError(
        "conflict",
        "citation analysis requires references",
        {
          reason: "basis_mismatch",
          kind: "note",
        },
      );
    }
    const validated = validateCitationAgainstReferences(
      prepared.publicPayload as unknown as CitationAnalysisArtifact,
      references.inspection.payload as unknown as SourceReferenceArtifact,
    );
    if (!validated.ok) {
      throw capabilityError(
        "conflict",
        "citation analysis references are stale",
        {
          reason: "basis_mismatch",
          kind: "note",
        },
      );
    }
  }
  void singleton;
}

async function executeCanonicalMutationEffects(
  request: MutationExecuteRequest,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  options: CanonicalMutationEffectOptions = {},
): Promise<MutationExecutionResult<JsonObject>> {
  if (!CANONICAL_MUTATION_OPERATIONS.has(String(request?.operation))) {
    throw capabilityError(
      "unsupported_operation",
      "mutation operation is unsupported",
      {
        memberOrOperation:
          trimText((request as { operation?: unknown } | null)?.operation) ||
          "mutations.execute",
      },
    );
  }
  if (request?.operation === "item.create") {
    return executeItemCreate(
      request,
      scope,
      control,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  if (isManagedSemanticOperation(request?.operation)) {
    return executeManagedSemanticMutationEffects(
      request as ManagedSemanticRequest,
      scope,
      control,
      options.semanticInput,
      options.beforeEffect,
    );
  }
  if (
    request?.operation === "notes.create" ||
    request?.operation === "notes.updateContent" ||
    request?.operation === "notes.remove" ||
    request?.operation === "notes.upsertPayload"
  ) {
    const { operation, ...noteRequest } = request;
    return executeNoteMutation(
      noteRequest,
      operation,
      scope,
      control,
      options.semanticInput || (request as unknown as JsonValue),
      options.beforeEffect,
    );
  }
  if (
    request?.operation === "attachments.create" ||
    request?.operation === "attachments.updateMetadata" ||
    request?.operation === "attachments.replaceFile" ||
    request?.operation === "attachments.move" ||
    request?.operation === "attachments.remove"
  ) {
    const { operation, ...attachmentRequest } = request;
    return executeAttachmentMutation(
      attachmentRequest,
      operation,
      scope,
      options.attachmentPrimitives || {},
      control,
      options.semanticInput || (request as unknown as JsonValue),
      options.beforeEffect,
    );
  }
  if (request?.operation === "statusTags.transition") {
    const { operation: _operation, ...statusRequest } = request;
    return executeStatusTagTransition(
      statusRequest,
      scope,
      control,
      options.semanticInput || (request as unknown as JsonValue),
      options.beforeEffect,
    );
  }
  if (request?.operation === "trash.setItemsState") {
    return executeCanonicalTrashMutation(
      request,
      scope,
      control,
      options.trashPrepared,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  if (request?.operation === "literature.ingest") {
    return executeCanonicalLiteratureIngest(
      request,
      scope,
      control,
      options.ingestPrepared,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  if (request?.operation === "item.changeType") {
    return executeItemChangeType(
      request,
      scope,
      control,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  if (
    request?.operation === "collection.remove" ||
    (request?.operation === "item.remove" &&
      request.disposition === "permanent")
  ) {
    return executeDestructiveCanonicalMutation(
      request,
      scope,
      control,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  if (request?.operation !== "item.updateMetadata") {
    return executeOtherCanonicalMutation(
      request,
      scope,
      control,
      options.beforeEffect,
      options.semanticInput,
    );
  }
  const normalized = normalizeItemUpdateMetadataRequest(request);
  try {
    return await executeReservedMutation({
      scope,
      operationId: normalized.operationId,
      operation: normalized.operation,
      // This executor's field projection is only for the native write. The
      // durable operation identity remains the control-normalized request.
      semanticInput: options.semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        await withZoteroHostSlice(control, () =>
          requireItem(normalized.itemRef, "item"),
        );
      },
      async execute() {
        const item = await withZoteroHostSlice(control, async () => {
          await options.beforeEffect?.("read");
          return requireItem(normalized.itemRef, "item");
        });
        if (item.isNote?.() || item.isAttachment?.() || item.isAnnotation?.()) {
          throw new MutationAuthorityExecutionError(
            "failed",
            "invalid_ref",
            "read",
            "refresh_and_retry_new_operation",
            { kind: "item", reason: "wrong_kind" },
            "item.updateMetadata requires an active regular item",
          );
        }
        const before = await withZoteroHostSlice(control, () =>
          canonicalItemVersion(item),
        );
        const { fields, fieldsChanged, creatorsChanged } =
          await withZoteroHostSlice(control, () => {
            let fields: Record<string, string | null> | undefined;
            if (normalized.patch.fields) {
              try {
                fields = applicableMetadataFieldPatch(
                  item,
                  normalized.patch.fields,
                );
              } catch (error) {
                const invalidField = Object.entries(
                  normalized.patch.fields,
                ).find(([field, value]) => {
                  try {
                    applicableMetadataFieldPatch(item, { [field]: value });
                    return false;
                  } catch {
                    return true;
                  }
                })?.[0];
                throw new MutationAuthorityExecutionError(
                  "failed",
                  "invalid_request",
                  "validation",
                  "refresh_and_retry_new_operation",
                  {
                    reason: "invalid_value",
                    field: invalidField
                      ? `patch.fields.${invalidField}`
                      : "patch.fields",
                    operation: "item.updateMetadata",
                  },
                  error instanceof Error
                    ? error.message
                    : "metadata field is invalid",
                );
              }
            }
            const currentCreators = (() => {
              try {
                return (
                  (
                    item as Zotero.Item & {
                      getCreators?: () => ZoteroHostMetadataCreatorDto[];
                    }
                  ).getCreators?.() || []
                );
              } catch {
                return [];
              }
            })();
            const fieldsChanged = Object.entries(fields || {}).some(
              ([field, value]) =>
                readField(item, field, FIELD_TEXT_LIMIT) !==
                String(value ?? ""),
            );
            const creatorsChanged =
              normalized.patch.creators !== undefined &&
              JSON.stringify(currentCreators) !==
                JSON.stringify(normalized.patch.creators);
            return { fields, fieldsChanged, creatorsChanged };
          });
        if (fieldsChanged || creatorsChanged) {
          try {
            await withZoteroHostSlice(control, async () => {
              await options.beforeEffect?.("effect");
              return brokerMutationPrimitives.parent.updateMetadata(item, {
                fields,
                creators: normalized.patch.creators,
              });
            });
          } catch (error) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "execution_failed",
              "commit",
              "retry_same_operation",
              { phase: "commit", recovery: "retry_same_operation" },
              typeof (error as Error)?.message === "string"
                ? (error as Error).message
                : "metadata update failed",
              [{ kind: "item", ref: normalized.itemRef }],
            );
          }
        }
        const { afterItem, after } = await withZoteroHostSlice(control, () => {
          const afterItem = requireItem(normalized.itemRef, "item");
          const after = canonicalItemVersion(afterItem);
          for (const [field, value] of Object.entries(fields || {})) {
            if (
              readField(afterItem, field, FIELD_TEXT_LIMIT) !==
              String(value ?? "")
            ) {
              throw new MutationAuthorityExecutionError(
                "unknown",
                "execution_failed",
                "verification",
                "reconcile",
                { phase: "verification", recovery: "reconcile" },
                "item metadata final state could not be confirmed",
                [{ kind: "item", ref: normalized.itemRef }],
              );
            }
          }
          return { afterItem, after };
        });
        const outcome =
          fieldsChanged || creatorsChanged ? "committed" : "unchanged";
        const change: MutationChangeDto = {
          entity: { kind: "item", ref: normalized.itemRef },
          effect: outcome === "committed" ? "updated" : "unchanged",
          before,
          after,
        };
        return {
          outcome,
          changes: [change],
          result: { item: canonicalMutationItemResult(afterItem) },
        };
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

async function prepareManagedScoreRadar(
  payload: JsonValue,
  control?: WorkflowCallControl,
): Promise<{ html: string; bindings: ResolvedNoteImageBinding[] }> {
  const images = createWorkflowPreparedImageScope({
    runScopeId: "managed-score-radar",
  });
  try {
    const score = normalizeLiteratureScore(payload);
    const image = await images.prepareLiteratureScoreRadar(
      score.dimensions.map(({ name, score }) => ({ name, score })),
      control,
    );
    return {
      html: '<img data-zs-score-radar="v1" data-zotero-agents-image-slot="radar" alt="Literature score radar" width="640" height="520">',
      bindings: [{ slot: "radar", blob: images.resolve(image.ref).blob }],
    };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (
      !control?.signal?.aborted &&
      (code === "unavailable" || code === "execution_failed")
    )
      return { html: "", bindings: [] };
    const canceled = control?.signal?.aborted || code === "canceled";
    const limited = code === "resource_limited";
    throw new MutationAuthorityExecutionError(
      canceled ? "canceled" : "failed",
      canceled ? "canceled" : limited ? "resource_limited" : "execution_failed",
      "staging",
      canceled ? "none" : "retry_same_operation",
      canceled
        ? { reason: "caller_signal" }
        : limited
          ? (
              error as {
                details: WorkflowHostErrorDetailsByCode["resource_limited"];
              }
            ).details
          : { phase: "staging", recovery: "retry_same_operation" },
      error instanceof Error ? error.message : "Score radar preparation failed",
    );
  } finally {
    images.dispose();
  }
}

async function cleanupManagedScoreRadar(
  note: Zotero.Item,
  oldHtml: string,
  operationId: string,
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
): Promise<MutationChangeDto[]> {
  const keys = new Set<string>();
  for (const [tag] of oldHtml.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\sdata-zs-score-radar\s*=\s*(?:"v1"|'v1')/i.test(tag)) continue;
    const key = tag.match(
      /\sdata-attachment-key\s*=\s*(?:"([^"]+)"|'([^']+)')/i,
    );
    if (key) keys.add(key[1] || key[2]);
  }
  if (!keys.size) return [];
  const retained = await withZoteroHostSlice(control, () =>
    managedNoteImageKeys(String(note.getNote?.() || "")),
  );
  const payloadKeys = new Set(
    (await listMutationPayloadBlocks(note, control)).map(
      (block) => block.attachmentKey,
    ),
  );
  const changes: MutationChangeDto[] = [];
  for (const key of keys) {
    if (retained.has(key) || payloadKeys.has(key)) continue;
    await withZoteroHostSlice(control, async () => {
      const attachment = resolveZotero().Items.getByLibraryAndKey?.(
        normalizeLibraryId(note.libraryID),
        key,
      );
      if (!attachment || Number(attachment.parentID) !== Number(note.id))
        return;
      const ref = canonicalItemRef(attachment);
      const before = canonicalItemVersion(attachment);
      try {
        await beforeEffect?.("effect");
        await brokerMutationPrimitives.item.remove(attachment);
        beforeEffect?.markRemoved([{ kind: "item", ref }]);
        beforeEffect?.markWritten([
          { kind: "item", ref: canonicalItemRef(note) },
        ]);
      } catch (error) {
        throw new MutationAuthorityExecutionError(
          "repair_required",
          "execution_failed",
          "cleanup",
          "manual_repair",
          { phase: "cleanup", recovery: "manual_repair" },
          error instanceof Error ? error.message : "Score radar cleanup failed",
          [{ kind: "item", ref: canonicalItemRef(note) }],
          [{ kind: "item", ref }],
        );
      }
      changes.push({
        entity: { kind: "item", ref },
        effect: "deleted",
        before,
        after: {
          revision: hashSynthesisContractCanonicalJson({
            ref,
            state: "deleted",
            operationId,
          }),
          state: "deleted",
        },
      });
    });
  }
  return changes;
}

async function executeManagedSemanticMutationEffects(
  request: ManagedSemanticRequest,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  semanticInput?: JsonValue,
  beforeEffect?: CanonicalMutationEffectGuard,
): Promise<MutationExecutionResult<JsonObject>> {
  let prepared: ManagedSemanticPrepared;
  try {
    prepared = normalizeManagedSemanticRequest(request);
  } catch (error) {
    mapManagedOwnerError(error);
  }

  let normalized = prepared!;
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: request.operation,
    });
  }
  assertWorkflowHostStrictJsonValue(
    (semanticInput || (request as unknown as JsonValue)) as JsonValue,
  );

  try {
    return await executeReservedMutation<JsonObject>({
      scope,
      operationId,
      operation: request.operation,
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      preflight: async () => {
        try {
          await preflightManagedSemanticRequest(request, normalized, control);
        } catch (error) {
          mapManagedOwnerError(error);
        }
      },
      execute: async () => {
        const radar =
          normalized.kind === "literature-score"
            ? await prepareManagedScoreRadar(normalized.publicPayload, control)
            : undefined;
        if (radar) {
          const rendered = managedArtifactContent(
            "literature-score",
            normalized.title,
            normalized.publicPayload,
            undefined,
            radar.html,
          );
          normalized = {
            ...normalized,
            content: rendered.content,
            payload: rendered.payload,
          };
        }
        let target = normalized.target;
        let parent: Zotero.Item | null = null;
        let note: Zotero.Item | null = null;
        let before: ReturnType<typeof canonicalNoteVersion> | null = null;
        let dependentStale = false;
        let referencesBasis: string | undefined;

        if (normalized.parentRef) {
          const singleton = await managedSingleton(
            normalized.parentRef,
            normalized.kind,
            control,
          );
          parent = singleton.parent;
          note = singleton.note;
          if (!note) {
            target = { kind: "create", parentRef: normalized.parentRef };
          } else {
            target = {
              kind: "update",
              noteRef: canonicalItemRef(note),
            };
          }
          if (normalized.kind === "citation-analysis") {
            const references = await managedSingleton(
              normalized.parentRef,
              "references",
              control,
            );
            if (
              !references.inspection ||
              references.inspection.kind !== "managed"
            ) {
              throw capabilityError(
                "conflict",
                "citation analysis requires references",
                {
                  reason: "basis_mismatch",
                  kind: "note",
                },
              );
            }
            const sourceReferences = references.inspection
              .payload as unknown as SourceReferenceArtifact;
            const citation =
              normalized.publicPayload as unknown as CitationAnalysisArtifact;
            const validated = validateCitationAgainstReferences(
              citation,
              sourceReferences,
            );
            if (!validated.ok) {
              throw capabilityError(
                "conflict",
                "citation analysis references are stale",
                {
                  reason: "basis_mismatch",
                  kind: "note",
                },
              );
            }
            referencesBasis =
              hashSynthesisContractCanonicalJson(sourceReferences);
            const stored = attachReferencesBasis(citation, referencesBasis);
            const content = managedArtifactContent(
              normalized.kind,
              normalized.title,
              stored as unknown as JsonValue,
            );
            prepared = {
              ...normalized,
              content: content.content,
              payload: content.payload,
              referencesBasis,
              publicPayload: stored as unknown as JsonValue,
            };
          } else if (normalized.kind === "references") {
            referencesBasis = hashSynthesisContractCanonicalJson(
              normalized.publicPayload,
            );
            const citation = await managedSingleton(
              normalized.parentRef,
              "citation-analysis",
              control,
            );
            if (citation.inspection?.kind === "managed") {
              const citationPayload = citation.inspection.payload as Record<
                string,
                unknown
              >;
              dependentStale =
                citationPayload.referencesBasis !== referencesBasis;
            }
          }
        } else {
          const directTarget = target;
          if (directTarget?.kind === "update") {
            note = await withZoteroHostSlice(control, () =>
              requireNote(directTarget.noteRef),
            );
          } else {
            parent = await withZoteroHostSlice(control, () =>
              requireItem(normalized.parentRef!, "note parent"),
            );
          }
        }

        const finalTarget = target;
        if (finalTarget?.kind === "update") {
          if (!note)
            note = await withZoteroHostSlice(control, () =>
              requireNote(finalTarget.noteRef),
            );
          before = await withZoteroHostSlice(control, async () => {
            await beforeEffect?.("read");
            return canonicalNoteVersion(note!);
          });
          const inspection = await inspectManagedNote(note!, {
            runNativeSlice: (run) => withZoteroHostSlice(control, run),
            checkCanceled: () => throwIfWorkflowCallCanceled(control),
          });
          if (
            inspection.kind !== "managed" ||
            inspection.noteKind !== normalized.kind
          ) {
            throw capabilityError(
              "conflict",
              "managed note kind does not match the writer",
              {
                reason: "ambiguous_state",
                kind: "note",
              },
            );
          }
        } else {
          if (!parent) throw notFoundError("item", normalized.parentRef);
          note = await withZoteroHostSlice(control, async () => {
            await beforeEffect?.("effect");
            const created = await brokerMutationPrimitives.note.create({
              content: normalized.content,
              parent,
              libraryID: normalizeLibraryId(parent!.libraryID),
              tags: [],
              collections: [],
            });
            beforeEffect?.markWritten([
              { kind: "item", ref: canonicalItemRef(parent!) },
              { kind: "item", ref: canonicalItemRef(created) },
            ]);
            return created;
          });
        }

        const currentHtml = await withZoteroHostSlice(control, () =>
          String(note!.getNote?.() || ""),
        );
        let radarAttachments: Zotero.Item[] = [];
        if (radar?.bindings.length) {
          try {
            const imported = await importPreparedNoteImages(
              note!,
              radar.bindings,
              control,
              beforeEffect,
            );
            radarAttachments = imported.attachments;
            normalized = {
              ...normalized,
              content: bindNoteImageSlots(
                normalized.content,
                imported.attachmentKeys,
              ),
            };
          } catch (error) {
            if (!before) {
              const residualRefs = await cleanupNoteMutationItems([note!]);
              if (residualRefs.length)
                throw new MutationAuthorityExecutionError(
                  "repair_required",
                  "execution_failed",
                  "cleanup",
                  "manual_repair",
                  { phase: "cleanup", recovery: "manual_repair" },
                  "Score note cleanup failed",
                  [{ kind: "item", ref: canonicalItemRef(note!) }],
                  residualRefs,
                );
            }
            throw error;
          }
        }
        if (currentHtml !== normalized.content) {
          try {
            await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              await brokerMutationPrimitives.note.update(
                note!,
                normalized.content,
              );
              beforeEffect?.markWritten([
                { kind: "item", ref: canonicalItemRef(note!) },
              ]);
            });
          } catch (error) {
            const residualRefs = await cleanupNoteMutationItems([
              ...radarAttachments,
              ...(!before && radar ? [note!] : []),
            ]);
            if (residualRefs.length)
              throw new MutationAuthorityExecutionError(
                "repair_required",
                "execution_failed",
                "commit",
                "manual_repair",
                { phase: "commit", recovery: "manual_repair" },
                "Score image write cleanup failed",
                [{ kind: "item", ref: canonicalItemRef(note!) }],
                residualRefs,
              );
            throw error;
          }
        }

        let payloadResult: Awaited<
          ReturnType<typeof upsertNotePayloadAttachment>
        >;
        try {
          const matches = (
            await listMutationPayloadBlocks(note!, control)
          ).filter(
            (block) => block.payloadType === normalized.payload.payloadType,
          );
          payloadResult = await upsertNotePayloadAttachment(
            note!,
            normalized.payload,
            matches,
            control,
            beforeEffect,
          );
        } catch (error) {
          if (
            radar &&
            (!(error instanceof MutationAuthorityExecutionError) ||
              error.status === "failed")
          ) {
            if (before)
              await withZoteroHostSlice(undefined, () =>
                brokerMutationPrimitives.note.update(note!, currentHtml),
              );
            const residualRefs = await cleanupNoteMutationItems([
              ...radarAttachments,
              ...(!before ? [note!] : []),
            ]);
            if (residualRefs.length)
              throw new MutationAuthorityExecutionError(
                "repair_required",
                "execution_failed",
                "cleanup",
                "manual_repair",
                { phase: "cleanup", recovery: "manual_repair" },
                "Score note cleanup failed",
                [{ kind: "item", ref: canonicalItemRef(note!) }],
                residualRefs,
              );
          }
          if (error instanceof MutationAuthorityExecutionError) throw error;
          throw new MutationAuthorityExecutionError(
            "failed",
            "execution_failed",
            "commit",
            "retry_same_operation",
            { phase: "commit", recovery: "retry_same_operation" },
            error instanceof Error
              ? error.message
              : "managed note payload upsert failed",
            note ? [{ kind: "item", ref: canonicalItemRef(note) }] : [],
          );
        }

        const committed = await withZoteroHostSlice(control, () => {
          const committedNote = requireNote(canonicalItemRef(note!));
          return {
            ref: canonicalItemRef(committedNote),
            after: canonicalNoteVersion(committedNote),
            note: committedNote,
          };
        });
        let detail: NoteDetailResultDto;
        try {
          detail = await readManagedNoteDetail(
            committed.note,
            { format: "html" },
            {
              runNativeSlice: (run) => withZoteroHostSlice(control, run),
              checkCanceled: () => throwIfWorkflowCallCanceled(control),
              readRevision: () => canonicalNoteVersion(committed.note).revision,
            },
          );
        } catch (error) {
          mapManagedOwnerError(error);
        }
        detail = await enrichManagedNoteDetail(detail!, control || {});
        if (detail!.kind !== "managed") {
          throw new MutationAuthorityExecutionError(
            "unknown",
            "execution_failed",
            "verification",
            "reconcile",
            { phase: "verification", recovery: "reconcile" },
            "managed note final state could not be confirmed",
            [{ kind: "item", ref: committed.ref }],
          );
        }
        const created = !before;
        const attachmentChanges: MutationChangeDto[] = [];
        for (const attachment of radarAttachments) {
          attachmentChanges.push({
            entity: { kind: "item", ref: canonicalItemRef(attachment) },
            effect: "created",
            before: null,
            after: canonicalItemVersion(attachment),
          });
        }
        if (radar)
          attachmentChanges.push(
            ...(await cleanupManagedScoreRadar(
              note!,
              currentHtml,
              operationId,
              control,
              beforeEffect,
            )),
          );
        if (payloadResult.createdAttachment) {
          attachmentChanges.push({
            entity: {
              kind: "item",
              ref: payloadResult.createdAttachment.ref,
            },
            effect: "created",
            before: null,
            after: payloadResult.createdAttachment.after,
          });
        }
        if (payloadResult.removedAttachment) {
          const removedRef = payloadResult.removedAttachment.ref;
          attachmentChanges.push({
            entity: { kind: "item", ref: removedRef },
            effect: "deleted",
            before: payloadResult.removedAttachment.before,
            after: {
              revision: hashSynthesisContractCanonicalJson({
                ref: removedRef,
                state: "deleted",
                operationId,
              }),
              state: "deleted",
            },
          });
        }
        return {
          outcome:
            created ||
            (radar !== undefined && currentHtml !== normalized.content) ||
            payloadResult.outcome !== "unchanged"
              ? "committed"
              : "unchanged",
          changes: [
            {
              entity: { kind: "item", ref: committed.ref },
              effect: created
                ? "created"
                : (radar !== undefined && currentHtml !== normalized.content) ||
                    payloadResult.outcome !== "unchanged"
                  ? "updated"
                  : "unchanged",
              before,
              after: committed.after,
            },
            ...attachmentChanges,
          ],
          result: strictJsonObject({
            note: detail,
            ...(referencesBasis ? { referencesBasis } : {}),
            ...(dependentStale ? { dependentStale: true } : {}),
          }),
        };
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError)
      throw mutationAdmissionError(error);
    throw error;
  }
}

function canonicalMutationScope(scope: ZoteroHostMutationCallerScope) {
  return trimText(scope?.ownerId, 256);
}

function preparedMutationInput(
  input: MutationRequestByOperation[MutationOperation],
) {
  assertCanonicalMutationExecuteInput(input);
  const semanticInput = isCanonicalRelatedMutationRequest(input)
    ? normalizeCanonicalRelatedMutationRequest(input)
    : input;
  assertWorkflowHostStrictJsonValue(semanticInput as unknown as JsonValue);
  return semanticInput as unknown as JsonValue;
}

const mutationSchemaAjv = new Ajv2020({
  allErrors: true,
  strict: false,
  logger: false,
});
const validateCanonicalMutationExecuteInput: ValidateFunction =
  mutationSchemaAjv.compile(MUTATION_EXECUTE_INPUT_SCHEMA);
const validateCanonicalMutationPreviewInput: ValidateFunction =
  mutationSchemaAjv.compile(MUTATION_PREVIEW_INPUT_SCHEMA);

function assertCanonicalMutationExecuteInput(value: unknown) {
  assertCanonicalMutationOperation(value);
  if (validateCanonicalMutationExecuteInput(value)) return;
  const first = validateCanonicalMutationExecuteInput.errors?.[0];
  throw capabilityError(
    "invalid_request",
    "mutation request does not match the canonical schema",
    {
      reason: "invalid_schema",
      ...(first?.instancePath
        ? { field: trimText(first.instancePath, 128) }
        : {}),
    },
  );
}

function assertCanonicalMutationPreviewInput(value: unknown) {
  assertCanonicalMutationOperation(value);
  if (validateCanonicalMutationPreviewInput(value)) return;
  const first = validateCanonicalMutationPreviewInput.errors?.[0];
  throw capabilityError(
    "invalid_request",
    "mutation preview request does not match the canonical schema",
    {
      reason: "invalid_schema",
      ...(first?.instancePath
        ? { field: trimText(first.instancePath, 128) }
        : {}),
    },
  );
}

function assertCanonicalMutationOperation(value: unknown) {
  const request =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as { operation?: unknown; source?: { kind?: unknown } })
      : null;
  const operation = request ? trimText(request.operation, 256) : "";
  if (
    operation === "attachments.replaceFile" &&
    request?.source?.kind === "linked_file"
  ) {
    throw capabilityError(
      "unsupported_operation",
      "linked-file replacement is unsupported",
      { memberOrOperation: "attachments.replaceFile" },
    );
  }
  if (CANONICAL_MUTATION_OPERATIONS.has(operation)) return;
  throw capabilityError(
    "unsupported_operation",
    "mutation operation is unsupported",
    { memberOrOperation: operation || "mutations.execute" },
  );
}

function preparedPreviewInput(
  input: MutationRequestByOperation[MutationOperation],
) {
  const { operationId: _operationId, ...preview } = input;
  return preview as MutationPreviewRequestByOperation[MutationPreviewOperation];
}

type DeclaredStoredAttachmentContent = Extract<
  MutationRequestByOperation["attachments.create"]["source"],
  { kind: "stored_file" }
>["content"];

function declaredStoredAttachmentManifest(
  input: MutationRequestByOperation[MutationOperation],
): DeclaredStoredAttachmentContent | undefined {
  if (
    (input.operation === "attachments.create" ||
      input.operation === "attachments.replaceFile") &&
    input.source.kind === "stored_file"
  ) {
    return input.source.content;
  }
  return undefined;
}

// The declared manifest follows the canonical contract shape (prefixed
// sha256), while a staged snapshot reports bare hex. Compare the exact bytes
// facts, not a blanket object hash, so a matching declaration is admitted and
// a changed declaration fails before any effect.
function assertPreparedStoredAttachmentMatches(
  declared: DeclaredStoredAttachmentContent,
  snapshot: PreparedStoredAttachment["snapshot"],
): void {
  const canonicalSha = (value: string) => value.replace(/^sha256:/, "");
  const sameFile = (
    left: { relativePath: string; sizeBytes: number; sha256: string },
    right: { relativePath: string; sizeBytes: number; sha256: string },
  ) =>
    left.relativePath === right.relativePath &&
    left.sizeBytes === right.sizeBytes &&
    canonicalSha(left.sha256) === canonicalSha(right.sha256);
  const declaredCompanions = [...declared.companions].sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath),
  );
  const matches =
    sameFile(declared.main, snapshot.main) &&
    declaredCompanions.length === snapshot.companions.length &&
    declaredCompanions.every((companion, index) =>
      sameFile(companion, snapshot.companions[index]),
    );
  if (!matches) {
    throw capabilityError(
      "invalid_request",
      "declared attachment content does not match the staged file snapshot",
      { reason: "invalid_value", field: "source.content" },
    );
  }
}

function isDestructivePreviewRequest(
  input: MutationRequestByOperation[MutationOperation],
): input is
  | MutationRequestByOperation["item.changeType"]
  | MutationRequestByOperation["item.remove"]
  | MutationRequestByOperation["collection.remove"] {
  return (
    input.operation === "item.changeType" ||
    input.operation === "collection.remove" ||
    (input.operation === "item.remove" && input.disposition === "permanent")
  );
}

function prepareCanonicalTrashMutation(request: TrashSetItemsStateRequest) {
  return prepareHostTrashMutation(request, {
    resolve: resolveItem,
    version: canonicalItemVersion,
  });
}

async function executeCanonicalTrashMutation(
  request: TrashSetItemsStateRequest,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  trustedPrepared?: PreparedHostTrashMutation,
  beforeEffect?: CanonicalMutationEffectGuard,
  semanticInput?: JsonValue,
): Promise<MutationExecutionResult<TrashSetItemsStateResultDto>> {
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation: request.operation,
    });
  }
  assertWorkflowHostStrictJsonValue(request as unknown as JsonValue);
  let prepared = trustedPrepared;
  try {
    return await executeReservedMutation<TrashSetItemsStateResultDto>({
      scope,
      operationId,
      operation: request.operation,
      semanticInput: semanticInput || (request as unknown as JsonValue),
      control,
      async preflight() {
        if (!prepared) {
          prepared = await withZoteroHostSlice(control, () =>
            prepareCanonicalTrashMutation(request),
          );
        }
      },
      async execute() {
        if (!prepared) throw preparedMutationStaleError();
        return withZoteroHostSlice(control, async () => {
          await beforeEffect?.("effect");
          throwIfWorkflowCallCanceled(control);
          return executeHostTrashMutation(prepared!, {
            resolve: resolveItem,
            version: canonicalItemVersion,
          });
        });
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

function mutationObservationEntityKey(entity: MutationEntityRef) {
  return `${entity.kind}:${entity.ref.libraryId}:${entity.ref.key}`;
}

function collectCanonicalMutationObservations(
  input: CanonicalMutationDomainInput,
  excludedEntities: ReadonlySet<string> = new Set(),
): MutationEntityObservationDto[] {
  const items = new Map<string, ZoteroHostItemRefInput>();
  const collections = new Map<string, ZoteroHostCollectionRefInput>();
  const addItem = (ref: ZoteroHostItemRefInput) => {
    const canonical = canonicalItemRef(ref);
    if (
      excludedEntities.has(
        mutationObservationEntityKey({ kind: "item", ref: canonical }),
      )
    ) {
      return;
    }
    items.set(`${canonical.libraryId}\n${canonical.key}`, canonical);
  };
  const addCollection = (ref: ZoteroHostCollectionRefInput) => {
    const canonical = canonicalCollectionRef(ref);
    if (
      excludedEntities.has(
        mutationObservationEntityKey({ kind: "collection", ref: canonical }),
      )
    ) {
      return;
    }
    collections.set(`${canonical.libraryId}\n${canonical.key}`, canonical);
  };
  switch (input.operation) {
    case "item.updateMetadata":
    case "item.changeType":
    case "item.remove":
    case "item.updateTags":
      addItem(input.itemRef);
      break;
    case "item.addRelated":
    case "item.removeRelated":
      addItem(input.sourceRef);
      input.relatedRefs.forEach(addItem);
      break;
    case "item.create":
      input.initialRelatedRefs?.forEach(addItem);
      input.collectionRefs?.forEach(addCollection);
      break;
    case "collection.create":
      if (input.placement.kind === "child")
        addCollection(input.placement.parentRef);
      input.initialMemberRefs?.forEach(addItem);
      break;
    case "collection.update":
      addCollection(input.collectionRef);
      if (input.patch.parentRef) addCollection(input.patch.parentRef);
      break;
    case "collection.updateMembership":
      addCollection(input.collectionRef);
      input.add.forEach(addItem);
      input.remove.forEach(addItem);
      break;
    case "collection.remove":
      addCollection(input.collectionRef);
      break;
    case "notes.create":
      if (input.placement.kind === "child") addItem(input.placement.parentRef);
      else input.placement.collectionRefs?.forEach(addCollection);
      break;
    case "notes.updateContent":
    case "notes.remove":
    case "notes.upsertPayload":
      addItem(input.noteRef);
      break;
    case "attachments.create":
      if (input.placement.kind === "child") addItem(input.placement.parentRef);
      else input.placement.collectionRefs?.forEach(addCollection);
      break;
    case "attachments.updateMetadata":
    case "attachments.replaceFile":
    case "attachments.move":
    case "attachments.remove":
      addItem(input.attachmentRef);
      if (input.operation === "attachments.move") {
        if (input.placement.kind === "child")
          addItem(input.placement.parentRef);
        else input.placement.collectionRefs?.forEach(addCollection);
      }
      break;
    case "statusTags.transition":
      addItem(input.itemRef);
      break;
    case "trash.setItemsState":
      input.itemRefs.forEach(addItem);
      break;
    case "literature.ingest":
      if (input.collectionRef) addCollection(input.collectionRef);
      break;
    case "managed_note.write_custom":
    case "managed_note.write_conversation": {
      if (input.target.kind === "create") addItem(input.target.parentRef);
      else addItem(input.target.noteRef);
      break;
    }
    case "literature_artifact.upsert_digest":
    case "literature_artifact.upsert_references":
    case "literature_artifact.upsert_citation_analysis":
    case "literature_artifact.upsert_score": {
      addItem(input.parentRef);
      const parent = resolveItem(canonicalItemRef(input.parentRef));
      if (parent) {
        for (const id of getChildItemIds(parent, "getNotes")) {
          const child = resolveZotero().Items.get(id);
          if (child?.isNote?.()) addItem(canonicalItemRef(child));
        }
      }
      break;
    }
  }
  const observations: MutationEntityObservationDto[] = [];
  for (const ref of items.values()) {
    const item = requireItem(ref, "mutation target");
    observations.push({
      entity: { kind: "item", ref },
      version: canonicalItemVersion(item),
    });
  }
  for (const ref of collections.values()) {
    const collection = resolveCollection(ref);
    if (!collection) throw notFoundError("collection", ref);
    observations.push({
      entity: { kind: "collection", ref },
      version: canonicalCollectionVersion(collection),
    });
  }
  observations.sort((left, right) =>
    JSON.stringify(left.entity).localeCompare(JSON.stringify(right.entity)),
  );
  return observations;
}

function assertCanonicalMutationObservations(
  expected: MutationEntityObservationDto[],
  input: MutationRequestByOperation[MutationOperation],
  excludedEntities: ReadonlySet<string> = new Set(),
) {
  const current = collectCanonicalMutationObservations(input, excludedEntities);
  const remainingExpected = expected.filter(
    ({ entity }) => !excludedEntities.has(mutationObservationEntityKey(entity)),
  );
  if (
    hashSynthesisContractCanonicalJson(current) !==
    hashSynthesisContractCanonicalJson(remainingExpected)
  ) {
    throw preparedMutationStaleError();
  }
}

function currentMutationEntityObservation(entity: MutationEntityRef) {
  if (entity.kind === "item") {
    const ref = canonicalItemRef(entity.ref);
    return {
      entity: { kind: "item" as const, ref },
      version: canonicalItemVersion(requireItem(ref, "mutation target")),
    };
  }
  const ref = canonicalCollectionRef(entity.ref);
  const collection = resolveCollection(ref);
  if (!collection) throw notFoundError("collection", ref);
  return {
    entity: { kind: "collection" as const, ref },
    version: canonicalCollectionVersion(collection),
  };
}

function assertPreparedMutationEntityObservations(
  expected: readonly MutationEntityObservationDto[],
  removedEntities: ReadonlySet<string>,
) {
  const current = expected
    .filter(
      ({ entity }) =>
        !removedEntities.has(mutationObservationEntityKey(entity)),
    )
    .map(({ entity }) => currentMutationEntityObservation(entity));
  const remainingExpected = expected.filter(
    ({ entity }) => !removedEntities.has(mutationObservationEntityKey(entity)),
  );
  if (
    hashSynthesisContractCanonicalJson(current) !==
    hashSynthesisContractCanonicalJson(remainingExpected)
  ) {
    throw preparedMutationStaleError();
  }
}

type CanonicalMutationDomainInput =
  | MutationExecuteRequest
  | MutationPreviewRequestByOperation[MutationPreviewOperation];

function preflightItemUpdateMetadataDomain(
  input: Extract<
    CanonicalMutationDomainInput,
    { operation: "item.updateMetadata" }
  >,
) {
  const itemRef = canonicalItemRef(input.itemRef);
  const fields = input.patch?.fields;
  const creators = input.patch?.creators;
  if (fields === undefined && creators === undefined) {
    throw capabilityError("invalid_request", "metadata patch is empty", {
      reason: "missing_field",
      field: "patch",
      operation: "item.updateMetadata",
    });
  }
  if (fields !== undefined) {
    if (!fields || Array.isArray(fields) || typeof fields !== "object") {
      throw capabilityError("invalid_request", "fields patch is invalid", {
        reason: "invalid_type",
        field: "patch.fields",
        operation: "item.updateMetadata",
      });
    }
    if (Object.keys(fields).length > 512) {
      throw capabilityError("resource_limited", "fields patch is too large", {
        resource: "entries",
        limit: 512,
        observed: Object.keys(fields).length,
      });
    }
    for (const [field, value] of Object.entries(fields)) {
      if (
        !field.trim() ||
        (typeof value !== "string" && value !== null) ||
        (typeof value === "string" && value.length > FIELD_TEXT_LIMIT)
      ) {
        throw capabilityError("invalid_request", "field patch is invalid", {
          reason: "invalid_value",
          field: `patch.fields.${field}`,
          operation: "item.updateMetadata",
        });
      }
    }
  }
  if (creators !== undefined && !Array.isArray(creators)) {
    throw capabilityError("invalid_request", "creators patch is invalid", {
      reason: "invalid_type",
      field: "patch.creators",
      operation: "item.updateMetadata",
    });
  }
  return { itemRef, patch: input.patch };
}

async function preflightCanonicalMutationDomain(
  input: CanonicalMutationDomainInput,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
) {
  if (input.operation === "item.create") {
    const itemType = trimText(input.itemType, 128);
    if (!itemType) {
      throw capabilityError(
        "invalid_request",
        "item create request is invalid",
        {
          reason: "invalid_value",
          operation: input.operation,
        },
      );
    }
    await withZoteroHostSlice(control, () => {
      resolveZotero().ItemTypes.getID(itemType);
      const probe = new (resolveZotero().Item as typeof Zotero.Item)(
        itemType as any,
      );
      validateFieldPatch(probe, input.fields || {});
      const libraryId =
        parsePositiveInteger(input.libraryId) || normalizeLibraryId(undefined);
      for (const ref of input.collectionRefs || []) {
        const collection = resolveCollection(canonicalCollectionRef(ref));
        if (!collection) throw notFoundError("collection", ref);
        if (
          normalizeLibraryId(
            (collection as { libraryID?: unknown }).libraryID,
          ) !== libraryId
        ) {
          throw capabilityError(
            "invalid_request",
            "item placement crosses libraries",
            {
              reason: "invalid_combination",
              operation: input.operation,
            },
          );
        }
      }
      for (const ref of input.initialRelatedRefs || []) {
        const related = requireItem(canonicalItemRef(ref), "related item");
        if (
          canonicalItemState(related) !== "active" ||
          normalizeLibraryId(related.libraryID) !== libraryId
        ) {
          throw capabilityError(
            "invalid_request",
            "initial related items are invalid",
            {
              reason: "invalid_combination",
              operation: input.operation,
            },
          );
        }
      }
    });
    return;
  }
  if (input.operation === "item.updateMetadata") {
    const normalized = preflightItemUpdateMetadataDomain(input);
    await withZoteroHostSlice(control, () => {
      const item = requireItem(normalized.itemRef, "item");
      if (item.isNote?.() || item.isAttachment?.() || item.isAnnotation?.()) {
        throw capabilityError("invalid_ref", "item is not a regular item", {
          kind: "item",
          reason: "wrong_kind",
        });
      }
      if (normalized.patch.fields)
        applicableMetadataFieldPatch(item, normalized.patch.fields);
    });
    return;
  }
  if (input.operation === "item.changeType") {
    const normalized = {
      itemRef: canonicalItemRef(input.itemRef),
      targetItemType: trimText(input.targetItemType, 128),
      incompatibleData: input.incompatibleData,
    };
    await withZoteroHostSlice(control, () => {
      const basis = buildItemChangeTypePreview(normalized);
      if (
        normalized.incompatibleData === "reject" &&
        (basis.plan.dropped.length || basis.plan.movedToExtra.length)
      ) {
        throw capabilityError(
          "conflict",
          "incompatible item data prevents conversion",
          {
            reason: "ambiguous_state",
            kind: "item",
          },
        );
      }
    });
    return;
  }
  if (
    input.operation === "item.remove" ||
    input.operation === "collection.remove"
  ) {
    const preview = (
      "operationId" in input ? preparedPreviewInput(input) : input
    ) as
      | MutationPreviewRequestByOperation["item.remove"]
      | MutationPreviewRequestByOperation["collection.remove"];
    await withZoteroHostSlice(control, () =>
      prepareLegacyDestructiveMutation(preview, scope),
    );
    return;
  }
  if (input.operation === "trash.setItemsState") {
    await withZoteroHostSlice(control, () =>
      prepareCanonicalTrashMutation(input as TrashSetItemsStateRequest),
    );
    return;
  }
  if (input.operation === "literature.ingest") {
    await prepareCanonicalLiteratureIngest(input, control);
    return;
  }
  if (input.operation === "statusTags.transition") {
    normalizeStatusTransitionKeys(input.add, "add");
    normalizeStatusTransitionKeys(input.remove, "remove");
    await withZoteroHostSlice(control, () =>
      requireItem(canonicalItemRef(input.itemRef), "status item"),
    );
    return;
  }
  if (isManagedSemanticOperation(input.operation)) {
    const managedRequest = input as ManagedSemanticRequest;
    let prepared: ManagedSemanticPrepared;
    try {
      prepared = normalizeManagedSemanticRequest(managedRequest);
      await preflightManagedSemanticRequest(managedRequest, prepared, control);
    } catch (error) {
      mapManagedOwnerError(error);
    }
    return;
  }
  if (
    input.operation === "notes.create" ||
    input.operation === "notes.updateContent" ||
    input.operation === "notes.remove" ||
    input.operation === "notes.upsertPayload"
  ) {
    const { operation, ...noteRequest } = input;
    const noteCreate =
      operation === "notes.create"
        ? resolveNoteCreateRequest(noteRequest as NoteCreateRequestDto)
        : null;
    if (operation === "notes.create" || operation === "notes.updateContent") {
      normalizeNoteContentInput(
        (noteRequest as NoteCreateRequestDto | NoteUpdateContentRequestDto)
          .content,
      );
    }
    const logicalPayload =
      operation === "notes.upsertPayload"
        ? normalizeLogicalNotePayloadRequest(
            noteRequest as NotePayloadUpsertRequestDto,
          )
        : null;
    if (noteCreate) {
      await withZoteroHostSlice(control, () => {
        if (noteCreate.placement.kind === "child") {
          requireItem(noteCreate.placement.parentRef, "note parent");
        }
      });
      return;
    }
    const noteRef = canonicalItemRef(
      (
        noteRequest as
          | NoteUpdateContentRequestDto
          | NoteRemoveRequestDto
          | NotePayloadUpsertRequestDto
      ).noteRef,
    );
    const note = await withZoteroHostSlice(control, () => requireNote(noteRef));
    if (operation === "notes.updateContent") {
      const detail = await readManagedNoteDetail(
        note,
        { format: "text" },
        {
          readRevision: () => canonicalNoteVersion(note).revision,
        },
      );
      if (detail.kind === "managed") {
        throw capabilityError(
          "conflict",
          "ordinary note content cannot update a managed note",
          { reason: "ambiguous_state", kind: "note" },
        );
      }
    }
    if (logicalPayload) {
      let inspection: Awaited<ReturnType<typeof inspectManagedNote>>;
      try {
        inspection = await inspectManagedNote(note, {
          runNativeSlice: (run) => withZoteroHostSlice(control, run),
          checkCanceled: () => throwIfWorkflowCallCanceled(control),
        });
      } catch (error) {
        mapManagedOwnerError(error);
      }
      if (
        Object.values(MANAGED_NOTE_PAYLOAD_TYPES).some(
          (payloadType) => payloadType === logicalPayload.payloadType,
        )
      ) {
        throw capabilityError(
          "conflict",
          "reserved managed payload requires its semantic owner",
          { reason: "ambiguous_state", kind: "note" },
        );
      }
      const matches = (await listMutationPayloadBlocks(note, control)).filter(
        (block) => block.payloadType === logicalPayload.payloadType,
      );
      if (matches.length > 1) {
        throw capabilityError("conflict", "note payload is ambiguous", {
          reason: "ambiguous_state",
          kind: "note",
        });
      }
    }
    return;
  }
  if (
    input.operation === "attachments.create" ||
    input.operation === "attachments.updateMetadata" ||
    input.operation === "attachments.replaceFile" ||
    input.operation === "attachments.move" ||
    input.operation === "attachments.remove"
  ) {
    // Attachment execution owns the source and native file lifecycle. Its
    // structural validation is exercised below without a resource primitive.
    await withZoteroHostSlice(control, () => {
      if (input.operation === "attachments.create") {
        if (input.placement.kind === "child") {
          requireItem(
            canonicalItemRef(input.placement.parentRef),
            "parent item",
          );
        } else {
          const libraryId =
            parsePositiveInteger(input.placement.libraryId) ||
            normalizeLibraryId(undefined);
          for (const ref of input.placement.collectionRefs || []) {
            const collection = resolveCollection(canonicalCollectionRef(ref));
            if (!collection) throw notFoundError("collection", ref);
            if (
              normalizeLibraryId(
                (collection as { libraryID?: unknown }).libraryID,
              ) !== libraryId
            ) {
              throw capabilityError(
                "invalid_request",
                "attachment placement crosses libraries",
                { reason: "invalid_combination", operation: input.operation },
              );
            }
          }
        }
      } else {
        const attachment = requireAttachment(
          canonicalItemRef(input.attachmentRef),
        );
        if (attachment.isAnnotation?.() || attachment.isNote?.()) {
          throw capabilityError("invalid_ref", "attachment is invalid", {
            kind: "attachment",
            reason: "wrong_kind",
          });
        }
      }
    });
    return;
  }
  await preflightOtherCanonicalMutationDomain(
    input as Exclude<
      MutationExecuteRequest,
      | { operation: "item.create" }
      | { operation: "item.updateMetadata" }
      | { operation: "item.changeType" }
      | { operation: "collection.remove" }
    >,
    control,
  );
}

async function preflightCanonicalMutationForPublicSurface(
  input: CanonicalMutationDomainInput,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
) {
  try {
    await preflightCanonicalMutationDomain(input, scope, control);
  } catch (error) {
    if (error instanceof MutationAuthorityExecutionError) {
      throw new ZoteroHostCapabilityError(
        error.code,
        error.message,
        error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
      );
    }
    if (error instanceof TypeError) {
      throw capabilityError("invalid_request", "mutation request is invalid", {
        reason: "invalid_schema",
      });
    }
    throw error;
  }
}

async function authorityUnavailableMutationResult<
  TResult extends object,
>(args: {
  scope: ZoteroHostMutationCallerScope;
  operationId: string;
  operation: MutationOperation;
  semanticInput: JsonValue;
}) {
  return executeReservedMutation<TResult>({
    ...args,
    async execute() {
      throw new Error("unavailable mutation must not execute");
    },
  });
}

async function withPreparedFileCleanup<TResult>(
  cleanup: (() => Promise<void>) | undefined,
  work: () => Promise<TResult>,
): Promise<TResult> {
  let result!: TResult;
  let hasPrimaryError = false;
  let primaryError: unknown;
  try {
    result = await work();
  } catch (error) {
    hasPrimaryError = true;
    primaryError = error;
  }
  let cleanupFailed = false;
  let cleanupError: unknown;
  if (cleanup) {
    try {
      await cleanup();
    } catch (error) {
      cleanupFailed = true;
      cleanupError = error;
    }
  }
  if (hasPrimaryError) {
    if (!cleanupFailed) throw primaryError;
    if (primaryError instanceof MutationAuthorityExecutionError) {
      const primary = primaryError;
      const residualCount = Math.max(1, primary.residualRefs.length);
      const details =
        primary.code === "execution_failed"
          ? {
              phase: "cleanup" as const,
              recovery: "manual_repair" as const,
              affectedCount: Math.max(
                primary.affectedRefs.length,
                residualCount,
              ),
              residualCount,
            }
          : primary.details;
      throw new MutationAuthorityExecutionError(
        primary.status === "unknown" ? "unknown" : "repair_required",
        primary.code,
        "cleanup",
        "manual_repair",
        details,
        primary.message,
        primary.affectedRefs,
        primary.residualRefs,
      );
    }
    throw new MutationAuthorityExecutionError(
      "repair_required",
      "execution_failed",
      "cleanup",
      "manual_repair",
      {
        phase: "cleanup",
        recovery: "manual_repair",
        affectedCount: 1,
        residualCount: 1,
      },
      primaryError instanceof Error
        ? primaryError.message
        : "Mutation execution failed",
    );
  }
  if (cleanupFailed) {
    throw new MutationAuthorityExecutionError(
      "repair_required",
      "execution_failed",
      "cleanup",
      "manual_repair",
      {
        phase: "cleanup",
        recovery: "manual_repair",
        affectedCount: 1,
        residualCount: 1,
      },
      cleanupError instanceof Error
        ? cleanupError.message
        : "prepared attachment cleanup failed",
    );
  }
  return result;
}

function createCanonicalMutationControl(): ZoteroHostCanonicalMutationControl {
  const records = new WeakMap<object, PreparedCanonicalMutationRecord>();

  return Object.freeze({
    async prepare(args) {
      const input = preparedMutationInput(args.input);
      const replay = await lookupReservedMutation<object>({
        scope: args.scope,
        operationId: args.input.operationId,
        operation: args.input.operation,
        semanticInput: input,
      });
      if (replay.state === "settled") {
        return {
          state: "settled",
          result: replay.result as MutationExecutionResult<
            MutationResultByOperation[typeof args.input.operation]
          >,
        };
      }
      if (replay.state === "unavailable") {
        return {
          state: "settled",
          result: await authorityUnavailableMutationResult<
            MutationResultByOperation[typeof args.input.operation]
          >({
            scope: args.scope,
            operationId: args.input.operationId,
            operation: args.input.operation,
            semanticInput: input,
          }),
        };
      }

      const destructivePrepared = isDestructivePreviewRequest(args.input)
        ? await withZoteroHostSlice(args.control, () =>
            prepareLegacyDestructiveMutation(
              preparedPreviewInput(args.input) as
                | MutationPreviewRequestByOperation["item.changeType"]
                | MutationPreviewRequestByOperation["item.remove"]
                | MutationPreviewRequestByOperation["collection.remove"],
              args.scope,
            ),
          )
        : undefined;
      const trashPrepared =
        args.input.operation === "trash.setItemsState"
          ? await withZoteroHostSlice(args.control, () =>
              prepareCanonicalTrashMutation(
                args.input as TrashSetItemsStateRequest,
              ),
            )
          : undefined;
      const ingestPrepared =
        args.input.operation === "literature.ingest"
          ? await prepareCanonicalLiteratureIngest(
              args.input as LiteratureIngestRequestDto,
              args.control,
            )
          : undefined;
      if (!destructivePrepared && !trashPrepared && !ingestPrepared) {
        await preflightCanonicalMutationForPublicSurface(
          args.input,
          args.scope,
          args.control,
        );
      }
      const observations = destructivePrepared
        ? destructivePrepared.observations
        : trashPrepared
          ? trashPrepared.observations
          : ingestPrepared
            ? ingestPrepared.observations
            : await withZoteroHostSlice(args.control, () =>
                collectCanonicalMutationObservations(args.input),
              );
      const preview = await previewCanonicalMutation(
        preparedPreviewInput(args.input),
        args.scope,
      );
      const preparedStoredAttachment =
        args.input.operation === "attachments.create" ||
        args.input.operation === "attachments.replaceFile"
          ? await args.resources?.deferredStoredAttachment?.prepare(
              args.control,
            )
          : undefined;
      const declaredAttachmentManifest = declaredStoredAttachmentManifest(
        args.input,
      );
      if (declaredAttachmentManifest && preparedStoredAttachment) {
        assertPreparedStoredAttachmentMatches(
          declaredAttachmentManifest,
          preparedStoredAttachment.snapshot,
        );
      }
      const scope = canonicalMutationScope(args.scope);
      const semanticDigest = hashSynthesisContractCanonicalJson(input);
      const observationDigest =
        hashSynthesisContractCanonicalJson(observations);
      const planDigest = destructivePrepared
        ? destructivePrepared.planDigest
        : trashPrepared
          ? hashSynthesisContractCanonicalJson(trashPrepared.result)
          : hashSynthesisContractCanonicalJson(preview.plan);
      const prepared = Object.freeze({}) as PreparedCanonicalMutation<
        typeof args.input.operation
      >;
      records.set(prepared, {
        operation: args.input.operation,
        scope,
        semanticDigest,
        observations,
        observationDigest,
        planDigest,
        ...(destructivePrepared ? { destructivePrepared } : {}),
        ...(trashPrepared ? { trashPrepared } : {}),
        ...(ingestPrepared ? { ingestPrepared } : {}),
        expiresAt: Date.now() + PRIVATE_PREPARED_MUTATION_TTL_MS,
        ...(args.resources?.deferredStoredAttachment
          ? {
              deferredStoredAttachment: args.resources.deferredStoredAttachment,
            }
          : {}),
        ...(preparedStoredAttachment
          ? {
              preparedStoredAttachment,
              preparedFileSnapshot: preparedStoredAttachment.snapshot,
            }
          : {}),
        ...(args.resources?.preparedFiles
          ? { preparedFiles: args.resources.preparedFiles }
          : {}),
      });
      return {
        state: "prepared",
        preview: {
          ...preview,
          domainPlanDigest: hashSynthesisContractCanonicalJson({
            scope,
            operationId: args.input.operationId,
            semanticDigest,
            observationDigest,
            planDigest,
            ...(preparedStoredAttachment
              ? { preparedFileSnapshot: preparedStoredAttachment.snapshot }
              : {}),
          }),
        } as MutationPreviewResult<
          MutationPlanByOperation[typeof args.input.operation]
        >,
        prepared,
      };
    },

    async execute(args) {
      const record = records.get(args.prepared as object);
      if (!record) {
        throw preparedMutationStaleError();
      }
      args.onPreparedFileOwnershipTransferred?.();
      let preparedFileCleanupAttempted = false;
      const releasePreparedFiles = async () => {
        if (!record.preparedFiles || preparedFileCleanupAttempted) return;
        preparedFileCleanupAttempted = true;
        await record.preparedFiles.dispose();
      };
      const withOwnershipCleanup = async <T>(work: () => Promise<T>) => {
        let result!: T;
        let primaryError: unknown;
        try {
          result = await work();
        } catch (error) {
          primaryError = error;
        }
        let cleanupError: unknown;
        try {
          await releasePreparedFiles();
        } catch (error) {
          cleanupError = error;
        }
        if (primaryError !== undefined) throw primaryError;
        if (cleanupError !== undefined) throw cleanupError;
        return result;
      };
      return withOwnershipCleanup(async () => {
        const input = preparedMutationInput(args.input);
        if (
          record.operation !== args.input.operation ||
          record.scope !== canonicalMutationScope(args.scope) ||
          record.semanticDigest !== hashSynthesisContractCanonicalJson(input) ||
          record.expiresAt < Date.now()
        ) {
          throw preparedMutationStaleError();
        }
        const replay = await lookupReservedMutation<object>({
          scope: args.scope,
          operationId: args.input.operationId,
          operation: args.input.operation,
          semanticInput: input,
        });
        if (replay.state === "settled") {
          return replay.result as MutationExecutionResult<
            MutationResultByOperation[typeof args.input.operation]
          >;
        }
        if (replay.state === "unavailable") {
          return authorityUnavailableMutationResult<
            MutationResultByOperation[typeof args.input.operation]
          >({
            scope: args.scope,
            operationId: args.input.operationId,
            operation: args.input.operation,
            semanticInput: input,
          });
        }
        const expectedObservations = record.observations;
        const expectedObservationIndexes = new Map(
          expectedObservations.map((entry, index) => [
            mutationObservationEntityKey(entry.entity),
            index,
          ]),
        );
        const removedEntities = new Set<string>();
        let destructiveEffectStarted = false;
        let ingestRevalidated = false;
        const refreshExpectedEntities = (
          entities: readonly MutationEntityRef[],
        ) => {
          let added = false;
          let currentScopeKeys: Set<string> | undefined;
          for (const entity of entities) {
            const key = mutationObservationEntityKey(entity);
            if (removedEntities.has(key)) continue;
            const index = expectedObservationIndexes.get(key);
            if (
              index === undefined &&
              !record.destructivePrepared &&
              !record.ingestPrepared
            ) {
              currentScopeKeys ??= new Set(
                collectCanonicalMutationObservations(args.input).map(
                  ({ entity }) => mutationObservationEntityKey(entity),
                ),
              );
              if (!currentScopeKeys.has(key)) continue;
            }
            const observation = currentMutationEntityObservation(entity);
            if (index === undefined) {
              expectedObservations.push(observation);
              added = true;
            } else {
              expectedObservations[index] = observation;
            }
          }
          if (added) {
            expectedObservations.sort((left, right) =>
              JSON.stringify(left.entity).localeCompare(
                JSON.stringify(right.entity),
              ),
            );
            expectedObservationIndexes.clear();
            expectedObservations.forEach((entry, index) =>
              expectedObservationIndexes.set(
                mutationObservationEntityKey(entry.entity),
                index,
              ),
            );
          }
        };
        const beforeEffect = (async (phase, entities = []) => {
          if (record.destructivePrepared) {
            if (!destructiveEffectStarted) {
              await revalidateLegacyDestructiveMutation(
                record.destructivePrepared,
                preparedPreviewInput(args.input) as
                  | MutationPreviewRequestByOperation["item.changeType"]
                  | MutationPreviewRequestByOperation["item.remove"]
                  | MutationPreviewRequestByOperation["collection.remove"],
                args.scope,
              );
              if (phase === "effect") destructiveEffectStarted = true;
            } else {
              assertPreparedMutationEntityObservations(
                expectedObservations,
                removedEntities,
              );
            }
            return;
          }
          if (record.ingestPrepared) {
            if (!ingestRevalidated) {
              await revalidateCanonicalLiteratureIngest(
                record.ingestPrepared,
                args.input as LiteratureIngestRequestDto,
                args.control,
              );
              ingestRevalidated = true;
              return;
            }
            assertPreparedMutationEntityObservations(
              expectedObservations,
              removedEntities,
            );
            return;
          }
          if (!record.trashPrepared) {
            if (entities.length) {
              const keys = new Set(entities.map(mutationObservationEntityKey));
              assertPreparedMutationEntityObservations(
                expectedObservations.filter(({ entity }) =>
                  keys.has(mutationObservationEntityKey(entity)),
                ),
                removedEntities,
              );
            } else {
              assertCanonicalMutationObservations(
                expectedObservations,
                args.input,
              );
            }
          }
        }) as CanonicalMutationEffectGuard;
        beforeEffect.markWritten = (entities) => {
          if (record.trashPrepared) {
            return;
          }
          if (record.destructivePrepared || record.ingestPrepared) {
            refreshExpectedEntities(entities);
            return;
          }
          refreshExpectedEntities(entities);
        };
        beforeEffect.markRemoved = (entities) => {
          for (const entity of entities) {
            removedEntities.add(mutationObservationEntityKey(entity));
          }
        };

        let primitives: ZoteroHostAttachmentMutationPrimitives = {};
        if (record.preparedStoredAttachment && record.preparedFiles) {
          const resolvedPreparedFile =
            await record.preparedFiles.resolveStoredAttachment(
              record.preparedStoredAttachment,
            );
          const admit = <T>(
            work: () => Promise<T> | T,
            phase: "read" | "effect" = "effect",
          ) =>
            withZoteroHostSlice(args.control, async () => {
              await beforeEffect(phase);
              const result = await work();
              if (
                phase === "effect" &&
                args.input.operation === "attachments.replaceFile"
              ) {
                beforeEffect.markWritten([
                  { kind: "item", ref: args.input.attachmentRef },
                ]);
              }
              return result;
            });
          primitives = {
            createStoredFile: async (request, parent) =>
              nativeMutations.attachments.importStoredAttachment({
                prepared: resolvedPreparedFile!,
                parent,
                libraryId: parent
                  ? normalizeLibraryId(parent.libraryID)
                  : request.placement.kind === "top_level"
                    ? parsePositiveInteger(request.placement.libraryId) ||
                      normalizeLibraryId(undefined)
                    : normalizeLibraryId(undefined),
                metadata: request.metadata,
                admit,
                afterImport: () => {
                  if (parent) {
                    beforeEffect.markWritten([
                      { kind: "item", ref: canonicalItemRef(parent) },
                    ]);
                  }
                },
              }),
            replaceFile: async (request, attachment) =>
              nativeMutations.attachments.replaceStoredAttachment({
                operationId: request.operationId,
                prepared: resolvedPreparedFile!,
                attachment,
                admit,
              }),
            cleanupPreparedFile: releasePreparedFiles,
          };
        }
        try {
          return (await executeCanonicalMutationEffects(
            args.input,
            args.scope,
            args.control,
            {
              attachmentPrimitives: primitives,
              beforeEffect,
              semanticInput: input,
              ...(record.trashPrepared
                ? { trashPrepared: record.trashPrepared }
                : {}),
              ...(record.ingestPrepared
                ? { ingestPrepared: record.ingestPrepared }
                : {}),
            },
          )) as MutationExecutionResult<
            MutationResultByOperation[typeof args.input.operation]
          >;
        } catch (error) {
          if (
            record.preparedStoredAttachment &&
            !preparedFileCleanupAttempted
          ) {
            preparedFileCleanupAttempted = true;
            await record.preparedFiles?.dispose();
          }
          throw error;
        }
      });
    },

    normalizeManagedAuthoring: (args) =>
      normalizeManagedArtifactAuthoring(args),
  }) as ZoteroHostCanonicalMutationControl;
}

export function getZoteroHostCanonicalMutationControl(
  broker: ZoteroHostCapabilityBroker,
) {
  const control = canonicalMutationControls.get(broker);
  if (!control) {
    throw new Error("Broker does not own a canonical mutation control");
  }
  return control;
}

async function executeCanonicalMutationLifecycle(
  broker: ZoteroHostCapabilityBroker,
  input: MutationExecuteRequest,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
): Promise<MutationExecutionResult<JsonObject>> {
  try {
    const trusted = getZoteroHostCanonicalMutationControl(broker);
    const prepared = await trusted.prepare({ input, scope, control });
    if (prepared.state === "settled") {
      return prepared.result;
    }
    return await trusted.execute({
      input,
      scope,
      prepared: prepared.prepared,
      control,
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    if (error instanceof MutationAuthorityExecutionError) {
      throw new ZoteroHostCapabilityError(
        error.code,
        error.message,
        error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
      );
    }
    if (error instanceof TypeError) {
      if (/exceeds|too large|limit/i.test(error.message)) {
        throw capabilityError(
          "resource_limited",
          "mutation request exceeds a resource limit",
          { resource: "characters", limit: 1_048_576, observed: 1_048_577 },
        );
      }
      throw capabilityError("invalid_request", "mutation request is invalid", {
        reason: "invalid_schema",
      });
    }
    throw error;
  }
}

async function executeManagedSemanticMutation(
  broker: ZoteroHostCapabilityBroker,
  request:
    | ManagedNoteWriteRequestDto
    | LiteratureDigestUpsertRequestDto
    | LiteratureReferencesUpsertRequestDto
    | LiteratureCitationAnalysisUpsertRequestDto
    | LiteratureScoreUpsertRequestDto,
  kind: ManagedNoteKind,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
): Promise<MutationExecutionResult<JsonObject>> {
  const operation: ManagedSemanticOperation =
    kind === "custom"
      ? "managed_note.write_custom"
      : kind === "conversation-note"
        ? "managed_note.write_conversation"
        : kind === "digest"
          ? "literature_artifact.upsert_digest"
          : kind === "references"
            ? "literature_artifact.upsert_references"
            : kind === "citation-analysis"
              ? "literature_artifact.upsert_citation_analysis"
              : "literature_artifact.upsert_score";
  return executeCanonicalMutationLifecycle(
    broker,
    { ...request, operation } as MutationExecuteRequest,
    scope,
    control,
  );
}

function logicalPayloadFromTransferValue(
  value: NotePayloadValueDto,
): LogicalNotePayloadDto {
  if (value.summary.state !== "available") {
    throw capabilityError(
      "execution_failed",
      "managed note auxiliary payload could not be transferred",
      { phase: "read", recovery: "retry_same_operation" },
    );
  }
  assertWorkflowHostStrictJsonValue(value.value);
  return {
    payloadType: value.summary.payloadType,
    noteKind: value.summary.noteKind,
    schemaVersion: value.summary.version,
    format: value.summary.format,
    value: value.value,
  };
}

function canonicalTransferPayloadSummary(
  block: ZoteroNotePayloadBlock,
  note: Zotero.Item,
  blocks: readonly ZoteroNotePayloadBlock[],
): NotePayloadSummaryDto {
  const summary = canonicalPayloadSummary(block, note);
  if (
    blocks.filter((candidate) => candidate.payloadType === block.payloadType)
      .length !== 1
  ) {
    throw capabilityError("conflict", "auxiliary payload type is duplicated", {
      reason: "ambiguous_state",
      kind: "note",
    });
  }
  // A detached logical value does not need its source HTML anchor.
  if (
    (block.anchorStatus === "missing" || block.anchorStatus === "stale") &&
    summary.issues.length === 1 &&
    summary.issues[0].code === "anchor_stale"
  ) {
    return { ...summary, state: "available", issues: [] };
  }
  return summary;
}

type PreparedLegacyMigrationCleanup = {
  notes: Array<{
    ref: ZoteroHostItemRefInput;
    note: Zotero.Item;
    before: ReturnType<typeof canonicalNoteVersion>;
    cleanHtml: string;
  }>;
  payloadRefs: ZoteroHostItemRefInput[];
  preparedTrash: PreparedHostTrashMutation[];
};

type LegacyMigrationCleanupExecution = {
  changes: MutationChangeDto[];
  cleanedNoteRefs: ZoteroHostItemRefInput[];
  trashedPayloadRefs: ZoteroHostItemRefInput[];
};

function normalizeLegacyMigrationCleanupPlan(
  input: LegacyMigrationCleanupPlan,
): LegacyMigrationCleanupPlan {
  if (
    !input ||
    !Array.isArray(input.notes) ||
    !Array.isArray(input.payloadRefs)
  ) {
    throw capabilityError(
      "invalid_request",
      "migration cleanup plan is invalid",
      { reason: "invalid_schema", field: "migrationCleanup" },
    );
  }
  const noteRefs = new Set<string>();
  const notes = input.notes.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw capabilityError(
        "invalid_request",
        "migration cleanup note is invalid",
        { reason: "invalid_schema", field: `migrationCleanup.notes.${index}` },
      );
    }
    const ref = canonicalItemRef(entry.ref);
    const identity = `${ref.libraryId}:${ref.key}`;
    if (noteRefs.has(identity)) {
      throw capabilityError(
        "conflict",
        "migration cleanup note is duplicated",
        { reason: "ambiguous_state", kind: "note" },
      );
    }
    noteRefs.add(identity);
    const expectedRevision = trimText(entry.expectedRevision, 256);
    if (!expectedRevision || typeof entry.cleanHtml !== "string") {
      throw capabilityError(
        "invalid_request",
        "migration cleanup note facts are invalid",
        { reason: "invalid_schema", field: `migrationCleanup.notes.${index}` },
      );
    }
    const bytes = new TextEncoder().encode(entry.cleanHtml).byteLength;
    if (bytes > MANAGED_NOTE_RESULT_LIMIT) {
      throw capabilityError(
        "resource_limited",
        "legacy note HTML is too large",
        {
          resource: "characters",
          limit: MANAGED_NOTE_RESULT_LIMIT,
          observed: bytes,
        },
      );
    }
    return { ref, expectedRevision, cleanHtml: entry.cleanHtml };
  });
  const payloadRefs = [
    ...new Map(
      input.payloadRefs.map((entry) => {
        const ref = canonicalItemRef(entry);
        return [`${ref.libraryId}:${ref.key}`, ref] as const;
      }),
    ).values(),
  ];
  const identities = new Set([
    ...notes.map((entry) => `${entry.ref.libraryId}:${entry.ref.key}`),
    ...payloadRefs.map((entry) => `${entry.libraryId}:${entry.key}`),
  ]);
  const libraries = new Set([
    ...notes.map((entry) => entry.ref.libraryId),
    ...payloadRefs.map((entry) => entry.libraryId),
  ]);
  if (libraries.size > 1) {
    throw capabilityError(
      "invalid_request",
      "migration cleanup scope spans multiple libraries",
      { reason: "invalid_combination", field: "migrationCleanup" },
    );
  }
  if (identities.size > 100) {
    throw capabilityError(
      "resource_limited",
      "migration cleanup scope exceeds its bounded native slice",
      { resource: "items", limit: 100, observed: identities.size },
    );
  }
  return { notes, payloadRefs };
}

async function prepareLegacyMigrationCleanup(
  input: LegacyMigrationCleanupPlan,
  operationId: string,
  control?: WorkflowCallControl,
): Promise<PreparedLegacyMigrationCleanup> {
  const sliceSize = 25;
  const notes: PreparedLegacyMigrationCleanup["notes"] = [];
  for (let offset = 0; offset < input.notes.length; offset += sliceSize) {
    const page = input.notes.slice(offset, offset + sliceSize);
    const preparedPage = await withZoteroHostSlice(control, () =>
      page.map((entry) => {
        const note = requireNote(entry.ref);
        const before = canonicalNoteVersion(note);
        if (before.revision !== entry.expectedRevision) {
          throw new MutationAuthorityExecutionError(
            "failed",
            "conflict",
            "read",
            "refresh_and_retry_new_operation",
            { reason: "revision_mismatch", kind: "note" },
            "legacy note changed before migration cleanup",
            [{ kind: "item", ref: canonicalItemRef(note) }],
          );
        }
        return {
          ref: canonicalItemRef(note),
          note,
          before,
          cleanHtml: entry.cleanHtml,
        };
      }),
    );
    notes.push(...preparedPage);
  }
  const preparedTrash: PreparedHostTrashMutation[] = [];
  for (let offset = 0; offset < input.payloadRefs.length; offset += sliceSize) {
    const itemRefs = input.payloadRefs.slice(offset, offset + sliceSize);
    preparedTrash.push(
      await withZoteroHostSlice(control, () =>
        prepareCanonicalTrashMutation({
          operation: "trash.setItemsState",
          // This is an internal request inside the parent-set authority. It
          // deliberately reuses the parent-set identity; no receipt is made.
          operationId,
          itemRefs,
          state: "trashed",
        }),
      ),
    );
  }
  return {
    notes,
    payloadRefs: input.payloadRefs,
    preparedTrash,
  };
}

async function executeLegacyMigrationCleanupDirect(
  prepared: PreparedLegacyMigrationCleanup,
  control?: WorkflowCallControl,
): Promise<LegacyMigrationCleanupExecution> {
  const changes: MutationChangeDto[] = [];
  // Each note is one bounded Host slice. The outer authority identity remains
  // the same even though the local native work yields between notes.
  for (const plan of prepared.notes) {
    const change = await withZoteroHostSlice(control, async () => {
      const note = requireNote(plan.ref);
      const current = canonicalNoteVersion(note);
      if (current.revision !== plan.before.revision) {
        throw new MutationAuthorityExecutionError(
          "failed",
          "conflict",
          "read",
          "refresh_and_retry_new_operation",
          { reason: "revision_mismatch", kind: "note" },
          "legacy note changed before migration cleanup",
          [{ kind: "item", ref: plan.ref }],
        );
      }
      if (String(note.getNote?.() || "") !== plan.cleanHtml) {
        await updateNoteContentDirect(note, plan.cleanHtml);
      }
      const after = canonicalNoteVersion(note);
      return {
        entity: { kind: "item" as const, ref: plan.ref },
        effect:
          after.revision === plan.before.revision
            ? ("unchanged" as const)
            : ("updated" as const),
        before: plan.before,
        after,
      } satisfies MutationChangeDto;
    });
    changes.push(change);
  }
  for (const preparedTrash of prepared.preparedTrash) {
    const trash = await withZoteroHostSlice(control, () =>
      executeHostTrashMutation(preparedTrash, {
        resolve: resolveItem,
        version: canonicalItemVersion,
      }),
    );
    changes.push(...trash.changes);
  }
  return {
    changes,
    cleanedNoteRefs: prepared.notes.map((entry) => entry.ref),
    trashedPayloadRefs: prepared.payloadRefs,
  };
}

function managedCleanupRepairError(
  error: unknown,
  plans: ReadonlyArray<{ note: Zotero.Item | null }>,
  refs: readonly ZoteroHostItemRefInput[],
): MutationAuthorityExecutionError {
  const affectedRefs: MutationEntityRef[] = [
    ...plans.flatMap((plan) =>
      plan.note
        ? [{ kind: "item" as const, ref: canonicalItemRef(plan.note) }]
        : [],
    ),
    ...refs.map((ref) => ({ kind: "item" as const, ref })),
  ];
  const residualRefs =
    error instanceof MutationAuthorityExecutionError ? error.residualRefs : [];
  return new MutationAuthorityExecutionError(
    "repair_required",
    "execution_failed",
    "cleanup",
    "manual_repair",
    {
      phase: "cleanup",
      recovery: "manual_repair",
      affectedCount: affectedRefs.length,
      ...(residualRefs.length ? { residualCount: residualRefs.length } : {}),
    },
    error instanceof Error
      ? error.message
      : "managed note cleanup requires repair",
    affectedRefs,
    residualRefs,
  );
}

/**
 * Trusted local composition seam used by bundle/migration owners. It keeps a
 * single authority identity while applying the supplied semantic note set.
 * Public Workflow/Bridge projections never expose this route.
 */
async function executeManagedParentSetMutation(
  _broker: ZoteroHostCapabilityBroker,
  input: ManagedParentSetSemanticInput & { operationId: string },
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
): Promise<MutationExecutionResult<LiteratureArtifactApplyAnalysisResultDto>> {
  // This is a private composition seam.  Its durable authority identity must
  // describe the whole parent-set commit, rather than whichever public
  // operation happens to be present in the set.  The operation is deliberately
  // absent from MutationOperation/preview/request projections, so workflows
  // cannot expose it as a seventh wire mutation.
  const operation: WorkflowHostMutationReceiptOperation =
    "managed_note.apply_parent_set";
  const analysisReadMode = input.replaceInvalidAnalysisArtifacts
    ? "skip"
    : undefined;
  const migrationCleanup = input.migrationCleanup
    ? normalizeLegacyMigrationCleanupPlan(input.migrationCleanup)
    : undefined;
  const semanticInput = strictJsonObject({
    parentRef: input.parentRef,
    ...(input.compactCitationSnippets ? { compactCitationSnippets: true } : {}),
    ...(input.entries ? { entries: input.entries } : {}),
    ...(input.references ? { references: input.references } : {}),
    ...(input.citationAnalysis
      ? { citationAnalysis: input.citationAnalysis }
      : {}),
    ...(input.matchingMetadata
      ? { matchingMetadata: input.matchingMetadata }
      : {}),
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
    ...(input.preparedImage ? { preparedImage: input.preparedImage } : {}),
    ...(input.imageAltText ? { imageAltText: input.imageAltText } : {}),
    ...(migrationCleanup
      ? {
          migrationCleanup: {
            notes: migrationCleanup.notes.map((note) => ({
              ref: note.ref,
              expectedRevision: note.expectedRevision,
              cleanHtml: note.cleanHtml,
            })),
            payloadRefs: migrationCleanup.payloadRefs,
          },
        }
      : {}),
  });
  assertWorkflowHostStrictJsonValue(semanticInput);
  try {
    return await executeReservedMutation<LiteratureArtifactApplyAnalysisResultDto>(
      {
        scope,
        operationId: trimText(input.operationId, 129),
        operation,
        semanticInput,
        control,
        preflight: async () => {
          await withZoteroHostSlice(control, () => {
            const parent = requireItem(input.parentRef, "artifact parent");
            if (
              parent.isNote?.() ||
              parent.isAttachment?.() ||
              parent.isAnnotation?.()
            ) {
              throw invalidRefError(
                "item",
                "wrong_kind",
                "artifact parent must be a regular item",
              );
            }
            const db = (
              resolveZotero() as unknown as {
                DB?: { executeTransaction?: unknown };
              }
            ).DB;
            if (typeof db?.executeTransaction !== "function") {
              throw capabilityError(
                "unavailable",
                "Zotero transaction support is unavailable",
                {
                  reason: "capability",
                  kind: "note",
                },
              );
            }
            if (input.sourceRef) {
              const parentRef = canonicalItemRef(input.parentRef);
              const sourceRef = canonicalItemRef(input.sourceRef);
              if (sourceRef.libraryId !== parentRef.libraryId) {
                throw capabilityError(
                  "invalid_request",
                  "digest source reference must use the parent library",
                  { reason: "invalid_combination", field: "sourceRef" },
                );
              }
            }
            if (
              input.imageAltText !== undefined &&
              (typeof input.imageAltText !== "string" ||
                !input.imageAltText.trim() ||
                input.imageAltText.length > 4096)
            ) {
              throw capabilityError(
                "invalid_request",
                "representative image alt text is invalid",
                { reason: "invalid_value", field: "imageAltText" },
              );
            }
          });
          if (input.references) {
            const validated = validateSourceReferenceArtifact(input.references);
            if (!validated.ok) {
              throw capabilityError(
                "invalid_request",
                "references artifact is invalid",
                {
                  reason: "invalid_value",
                  field: "references",
                },
              );
            }
          }
          if (input.citationAnalysis) {
            const validated = validateCitationAnalysisArtifact(
              input.citationAnalysis,
            );
            if (!validated.ok) {
              throw capabilityError(
                "invalid_request",
                "citation analysis artifact is invalid",
                {
                  reason: "invalid_value",
                  field: "citationAnalysis",
                },
              );
            }
          }
          if (input.references && input.citationAnalysis) {
            const valid = validateCitationAgainstReferences(
              input.citationAnalysis,
              input.references,
            );
            if (!valid.ok) {
              throw capabilityError(
                "conflict",
                "citation analysis references are stale",
                {
                  reason: "basis_mismatch",
                  kind: "note",
                },
              );
            }
          }
          if (input.citationAnalysis && !input.references) {
            const refs = await managedSingleton(
              input.parentRef,
              "references",
              control,
              analysisReadMode,
            );
            if (!refs.inspection || refs.inspection.kind !== "managed") {
              throw capabilityError(
                "conflict",
                "citation analysis requires references",
                {
                  reason: "basis_mismatch",
                  kind: "note",
                },
              );
            }
            const valid = validateCitationAgainstReferences(
              input.citationAnalysis,
              refs.inspection.payload as unknown as SourceReferenceArtifact,
            );
            if (!valid.ok) {
              throw capabilityError(
                "conflict",
                "citation analysis references are stale",
                {
                  reason: "basis_mismatch",
                  kind: "note",
                },
              );
            }
          }
        },
        execute: async () => {
          try {
            const entries = (input.entries || []).map((entry) => ({
              ...entry,
            }));
            if (input.references) {
              entries.push({
                noteKind: "references",
                title: "References",
                payload: input.references as unknown as JsonValue,
              });
            }
            if (input.citationAnalysis) {
              let citationPayload: JsonValue =
                input.citationAnalysis as unknown as JsonValue;
              if (input.references) {
                citationPayload = attachReferencesBasis(
                  input.citationAnalysis,
                  hashSynthesisContractCanonicalJson(input.references),
                ) as unknown as JsonValue;
              } else {
                const refs = await managedSingleton(
                  input.parentRef,
                  "references",
                  control,
                  analysisReadMode,
                );
                if (refs.inspection?.kind === "managed") {
                  citationPayload = attachReferencesBasis(
                    input.citationAnalysis,
                    hashSynthesisContractCanonicalJson(refs.inspection.payload),
                  ) as unknown as JsonValue;
                }
              }
              entries.push({
                noteKind: "citation-analysis",
                title: "Citation Analysis",
                payload: citationPayload,
              });
            }
            if (entries.length === 0) {
              throw capabilityError(
                "invalid_request",
                "parent set has no semantic entries",
                {
                  reason: "missing_field",
                  field: "entries",
                },
              );
            }

            type ParentSetEntry = NonNullable<
              ManagedParentSetSemanticInput["entries"]
            >[number];
            type PreparedParentSetEntry = {
              entry: ParentSetEntry;
              content: string;
              payload: LogicalNotePayloadDto;
              parent: Zotero.Item;
              note: Zotero.Item | null;
              before: ReturnType<typeof canonicalNoteVersion> | null;
              replacement?: AnalysisArtifactReplacement;
              beforeHtml: string;
              beforeTags: string[];
              payloadBlocks: ZoteroNotePayloadBlock[];
              legacyPayloadBlocks: ZoteroNotePayloadBlock[];
              auxiliaryPayloads: Array<{
                payload: LogicalNotePayloadDto;
                blocks: ZoteroNotePayloadBlock[];
              }>;
              imageContent?: string;
              imageBindings?: ResolvedNoteImageBinding[];
              stagedImageFiles?: ReadonlyMap<
                string,
                PreparedNativeAttachmentFile
              >;
              stagedPayloadFiles?: ReadonlyMap<
                string,
                PreparedNativeAttachmentFile
              >;
            };
            async function resolveParentSetTarget(entry: ParentSetEntry) {
              if (
                !entry.migrationSourceRef &&
                entry.noteKind !== "custom" &&
                entry.noteKind !== "conversation-note"
              ) {
                return managedSingleton(
                  input.parentRef,
                  entry.noteKind,
                  control,
                  input.replaceInvalidAnalysisArtifacts ? "replace" : undefined,
                );
              }
              return withZoteroHostSlice(control, () => {
                const parent = requireItem(input.parentRef, "note parent");
                const note = entry.migrationSourceRef
                  ? requireNote(entry.migrationSourceRef)
                  : null;
                const targetParentId = note
                  ? Number(note.parentID || note.parentItemID || 0)
                  : 0;
                if (note && !targetParentId) {
                  throw capabilityError(
                    "invalid_request",
                    "migration target note has no parent",
                    {
                      reason: "invalid_value",
                      field: "entries.migrationSourceRef",
                    },
                  );
                }
                if (note && targetParentId !== Number(parent.id)) {
                  throw capabilityError(
                    "conflict",
                    "migration target note belongs to a different parent",
                    { reason: "basis_mismatch", kind: "note" },
                  );
                }
                return { parent, note, replacement: undefined };
              });
            }

            async function revalidateParentSetTarget(
              plan: PreparedParentSetEntry,
            ) {
              const current = await resolveParentSetTarget(plan.entry);
              const currentRef = current.note
                ? canonicalItemRef(current.note)
                : null;
              const plannedRef = plan.note ? canonicalItemRef(plan.note) : null;
              const currentRevision = current.note
                ? await withZoteroHostSlice(
                    control,
                    () => canonicalNoteVersion(current.note!).revision,
                  )
                : undefined;
              if (
                currentRef?.key !== plannedRef?.key ||
                currentRef?.libraryId !== plannedRef?.libraryId ||
                currentRevision !== plan.before?.revision ||
                current.replacement?.ref.key !== plan.replacement?.ref.key ||
                current.replacement?.revision !== plan.replacement?.revision
              ) {
                throw capabilityError(
                  "conflict",
                  "managed parent set changed during preparation",
                  { reason: "revision_mismatch", kind: "note" },
                );
              }
              return current;
            }

            const singletonKinds = new Set<ManagedNoteKind>([
              "digest",
              "references",
              "citation-analysis",
              "literature-score",
            ]);
            const seenKinds = new Set<ManagedNoteKind>();
            const plans: PreparedParentSetEntry[] = [];
            let referencesBasis: string | undefined;
            let dependentStale = false;
            let citationCompactionSource: CitationAnalysisArtifact | undefined;
            let citationSnippetCompaction:
              | LiteratureArtifactApplyAnalysisResultDto["citationSnippetCompaction"]
              | undefined;
            const referenceEntry = entries.find(
              (entry) => entry.noteKind === "references",
            );
            const citationEntryIndex = entries.findIndex(
              (entry) => entry.noteKind === "citation-analysis",
            );
            let referencePayload: SourceReferenceArtifact | undefined;
            if (referenceEntry) {
              const validated = validateSourceReferenceArtifact(
                referenceEntry.payload,
              );
              if (!validated.ok) {
                throw capabilityError(
                  "invalid_request",
                  "references artifact is invalid",
                  {
                    reason: "invalid_schema",
                    field: "entries.payload",
                  },
                );
              }
              referencePayload = validated.value;
              referencesBasis =
                hashSynthesisContractCanonicalJson(referencePayload);
              if (citationEntryIndex < 0) {
                const existingCitation = await callManagedOwner(() =>
                  managedSingleton(
                    input.parentRef,
                    "citation-analysis",
                    control,
                    analysisReadMode,
                  ),
                );
                if (existingCitation.inspection?.kind === "managed") {
                  const existingPayload = existingCitation.inspection
                    .payload as Record<string, unknown>;
                  dependentStale =
                    existingPayload.referencesBasis !== referencesBasis;
                }
              }
            }
            if (citationEntryIndex >= 0) {
              const citationEntry = entries[citationEntryIndex];
              const raw = citationEntry.payload as Record<string, unknown>;
              const { referencesBasis: _storedBasis, ...canonical } =
                raw && typeof raw === "object" && !Array.isArray(raw)
                  ? raw
                  : { value: raw };
              let validated = validateCitationAnalysisArtifact(canonical);
              if (!validated.ok) {
                throw capabilityError(
                  "invalid_request",
                  "citation analysis artifact is invalid",
                  { reason: "invalid_schema", field: "entries.payload" },
                );
              }
              if (input.compactCitationSnippets) {
                citationCompactionSource = validated.value;
                const compacted = compactCitationAnalysisSnippets(
                  validated.value,
                  512,
                );
                validated = validateCitationAnalysisArtifact(
                  compacted.artifact,
                );
                if (!validated.ok) {
                  throw capabilityError(
                    "invalid_request",
                    "compacted citation analysis artifact is invalid",
                    { reason: "invalid_schema", field: "entries.payload" },
                  );
                }
              }
              let refsForCitation = referencePayload;
              if (!refsForCitation) {
                const existingReferences = await managedSingleton(
                  input.parentRef,
                  "references",
                  control,
                  analysisReadMode,
                );
                if (existingReferences.inspection?.kind !== "managed") {
                  throw capabilityError(
                    "conflict",
                    "citation analysis requires references",
                    {
                      reason: "basis_mismatch",
                      kind: "note",
                    },
                  );
                }
                const validatedReferences = validateSourceReferenceArtifact(
                  existingReferences.inspection.payload,
                );
                if (!validatedReferences.ok) {
                  throw capabilityError(
                    "invalid_request",
                    "stored references artifact is invalid",
                    { reason: "invalid_schema", field: "references" },
                  );
                }
                refsForCitation = validatedReferences.value;
              }
              const valid = validateCitationAgainstReferences(
                validated.value,
                refsForCitation,
              );
              if (!valid.ok) {
                throw capabilityError(
                  "conflict",
                  "citation analysis references are stale",
                  {
                    reason: "basis_mismatch",
                    kind: "note",
                  },
                );
              }
              referencesBasis =
                hashSynthesisContractCanonicalJson(refsForCitation);
              entries[citationEntryIndex] = {
                ...citationEntry,
                payload: attachReferencesBasis(
                  validated.value,
                  referencesBasis,
                ) as unknown as JsonValue,
              };
            }
            for (const entry of entries) {
              const artifactKind = entry.noteKind;
              if (!MANAGED_NOTE_PAYLOAD_TYPES[artifactKind]) {
                throw capabilityError(
                  "invalid_request",
                  "managed note kind is invalid",
                  {
                    reason: "invalid_value",
                    field: "entries.noteKind",
                  },
                );
              }
              if (
                singletonKinds.has(artifactKind) &&
                seenKinds.has(artifactKind)
              ) {
                throw capabilityError(
                  "conflict",
                  "managed parent set contains duplicate note kinds",
                  {
                    reason: "ambiguous_state",
                    kind: "note",
                  },
                );
              }
              if (singletonKinds.has(artifactKind)) seenKinds.add(artifactKind);
              if (typeof entry.title !== "string" || !entry.title.trim()) {
                throw capabilityError(
                  "invalid_request",
                  "managed note title is invalid",
                  {
                    reason: "invalid_value",
                    field: "entries.title",
                  },
                );
              }
              assertWorkflowHostStrictJsonValue(entry.payload);
              if (artifactKind === "references") {
                const validated = validateSourceReferenceArtifact(
                  entry.payload,
                );
                if (!validated.ok) {
                  throw capabilityError(
                    "invalid_request",
                    "references artifact is invalid",
                    {
                      reason: "invalid_schema",
                      field: "entries.payload",
                    },
                  );
                }
              } else if (artifactKind === "citation-analysis") {
                const raw = entry.payload as Record<string, unknown>;
                const { referencesBasis: _referencesBasis, ...canonical } =
                  raw && typeof raw === "object" && !Array.isArray(raw)
                    ? raw
                    : { value: raw };
                const validated = validateCitationAnalysisArtifact(canonical);
                if (!validated.ok) {
                  throw capabilityError(
                    "invalid_request",
                    "citation analysis artifact is invalid",
                    {
                      reason: "invalid_schema",
                      field: "entries.payload",
                    },
                  );
                }
              } else if (artifactKind === "literature-score") {
                const validated = validateLiteratureScoreArtifact(
                  entry.payload,
                );
                if (!validated.ok) {
                  throw capabilityError(
                    "invalid_request",
                    "literature score artifact is invalid",
                    {
                      reason: "invalid_schema",
                      field: "entries.payload",
                    },
                  );
                }
              }
              let built: { content: string; payload: LogicalNotePayloadDto };
              const radar =
                artifactKind === "literature-score" &&
                entry.visibleHtml === undefined
                  ? await prepareManagedScoreRadar(entry.payload, control)
                  : undefined;
              if (
                artifactKind === "custom" ||
                artifactKind === "conversation-note"
              ) {
                const semantic = entry.payload as {
                  title?: unknown;
                  markdown?: unknown;
                };
                built = managedMarkdownPayload(
                  artifactKind,
                  entry.title || String(semantic.title || "Note"),
                  String(semantic.markdown || ""),
                );
              } else {
                if (
                  artifactKind === "citation-analysis" &&
                  input.compactCitationSnippets &&
                  citationCompactionSource &&
                  referencesBasis
                ) {
                  const buildAt = (maxCharacters: number) => {
                    const compacted = compactCitationAnalysisSnippets(
                      citationCompactionSource!,
                      maxCharacters,
                    );
                    const payload = attachReferencesBasis(
                      compacted.artifact,
                      referencesBasis!,
                    ) as unknown as JsonValue;
                    try {
                      return {
                        maxCharacters,
                        compacted,
                        payload,
                        built: managedArtifactContent(
                          "citation-analysis",
                          entry.title,
                          payload,
                          entry.visibleHtml,
                        ),
                      };
                    } catch (error) {
                      if (
                        error instanceof ZoteroNotePayloadResourceLimitError ||
                        (error instanceof ManagedNoteOwnerError &&
                          error.code === "resource_limited")
                      ) {
                        return null;
                      }
                      throw error;
                    }
                  };
                  let selected = buildAt(512);
                  if (!selected) {
                    selected = buildAt(0);
                    if (!selected) {
                      await callManagedOwner(() =>
                        Promise.resolve(
                          managedArtifactContent(
                            "citation-analysis",
                            entry.title,
                            attachReferencesBasis(
                              compactCitationAnalysisSnippets(
                                citationCompactionSource!,
                                0,
                              ).artifact,
                              referencesBasis!,
                            ) as unknown as JsonValue,
                            entry.visibleHtml,
                          ),
                        ),
                      );
                      throw new Error("unreachable managed Citation size gate");
                    }
                    let low = 1;
                    let high = 511;
                    while (low <= high) {
                      const middle = Math.floor((low + high) / 2);
                      const candidate = buildAt(middle);
                      if (candidate) {
                        selected = candidate;
                        low = middle + 1;
                      } else {
                        high = middle - 1;
                      }
                    }
                  }
                  entry.payload = selected.payload;
                  built = selected.built;
                  citationSnippetCompaction = {
                    truncatedSnippetCount:
                      selected.compacted.truncatedSnippetCount,
                    finalMaxCharacters: selected.maxCharacters,
                    originalPayloadBytes: new TextEncoder().encode(
                      JSON.stringify(citationCompactionSource),
                    ).byteLength,
                    finalPayloadBytes: new TextEncoder().encode(
                      JSON.stringify(selected.compacted.artifact),
                    ).byteLength,
                  };
                } else {
                  built = await callManagedOwner(() =>
                    Promise.resolve(
                      managedArtifactContent(
                        artifactKind as Exclude<
                          ManagedNoteKind,
                          "custom" | "conversation-note"
                        >,
                        entry.title,
                        entry.payload,
                        entry.visibleHtml,
                        radar?.html,
                      ),
                    ),
                  );
                }
              }
              const singleton = await resolveParentSetTarget(entry);
              const note = singleton.note;
              const before = note
                ? await withZoteroHostSlice(control, () =>
                    canonicalNoteVersion(note),
                  )
                : null;
              const beforeHtml = note
                ? await withZoteroHostSlice(control, () =>
                    String(note.getNote?.() || ""),
                  )
                : "";
              const beforeTags = note
                ? await withZoteroHostSlice(control, () => getTags(note))
                : [];
              if (
                entry.tags !== undefined &&
                (!Array.isArray(entry.tags) ||
                  entry.tags.some((tag) => typeof tag !== "string"))
              ) {
                throw capabilityError(
                  "invalid_request",
                  "managed note tags are invalid",
                  {
                    reason: "invalid_type",
                    field: "entries.tags",
                  },
                );
              }
              if (
                entry.visibleHtml !== undefined &&
                typeof entry.visibleHtml !== "string"
              ) {
                throw capabilityError(
                  "invalid_request",
                  "managed note visibleHtml is invalid",
                  {
                    reason: "invalid_type",
                    field: "entries.visibleHtml",
                  },
                );
              }
              if (entry.embeddedImages !== undefined) {
                assertWorkflowHostStrictJsonValue(
                  entry.embeddedImages as unknown as JsonValue,
                );
                if (
                  !Array.isArray(entry.embeddedImages) ||
                  entry.embeddedImages.some(
                    (image) =>
                      !image ||
                      typeof image.slot !== "string" ||
                      !image.slot.trim() ||
                      !image.preparedImage ||
                      image.preparedImage.kind !== "prepared_note_image" ||
                      typeof image.preparedImage.id !== "string" ||
                      !image.preparedImage.id.trim(),
                  )
                ) {
                  throw capabilityError(
                    "invalid_request",
                    "embedded images are invalid",
                    {
                      reason: "invalid_schema",
                      field: "entries.embeddedImages",
                    },
                  );
                }
              }
              const auxiliaryPayloads = (entry.auxiliaryPayloads || [])
                .map(logicalPayloadFromTransferValue)
                .filter(
                  (payload) =>
                    payload.payloadType !== built.payload.payloadType,
                );
              const auxiliaryPayloadTypes = new Set<string>();
              for (const payload of auxiliaryPayloads) {
                if (auxiliaryPayloadTypes.has(payload.payloadType)) {
                  throw capabilityError(
                    "conflict",
                    "auxiliary payload type is duplicated",
                    { reason: "ambiguous_state", kind: "note" },
                  );
                }
                auxiliaryPayloadTypes.add(payload.payloadType);
              }
              const payloadTypes = new Set<string>([
                built.payload.payloadType,
                ...auxiliaryPayloadTypes,
                ...(input.matchingMetadata && artifactKind === "digest"
                  ? ["literature-matching-metadata-json"]
                  : []),
              ]);
              const declaredPayloadSlots = new Set<string>();
              if (entry.payloadImageSlots !== undefined) {
                if (!Array.isArray(entry.payloadImageSlots)) {
                  throw capabilityError(
                    "invalid_request",
                    "payload image slots are invalid",
                    {
                      reason: "invalid_type",
                      field: "entries.payloadImageSlots",
                    },
                  );
                }
                for (const [
                  index,
                  payloadSlot,
                ] of entry.payloadImageSlots.entries()) {
                  if (
                    !payloadSlot ||
                    typeof payloadSlot.slot !== "string" ||
                    !NOTE_IMAGE_SLOT_PATTERN.test(payloadSlot.slot.trim()) ||
                    typeof payloadSlot.payloadType !== "string" ||
                    !payloadTypes.has(payloadSlot.payloadType.trim())
                  ) {
                    throw capabilityError(
                      "invalid_request",
                      "payload image slot is invalid",
                      {
                        reason: "invalid_schema",
                        field: `entries.payloadImageSlots.${index}`,
                      },
                    );
                  }
                  const key = `${payloadSlot.payloadType.trim()}\n${payloadSlot.slot.trim()}`;
                  if (declaredPayloadSlots.has(key)) {
                    throw capabilityError(
                      "conflict",
                      "payload image slot is duplicated",
                      { reason: "ambiguous_state", kind: "note" },
                    );
                  }
                  declaredPayloadSlots.add(key);
                }
              }
              let plannedContent =
                entry.visibleHtml !== undefined
                  ? entry.visibleHtml
                  : built.content;
              if (
                input.preparedImage &&
                artifactKind === "digest" &&
                !/data-zs-block\s*=\s*["']representative-image["']/iu.test(
                  plannedContent,
                )
              ) {
                const marker = `<div data-zs-block="representative-image" data-zs-version="1" data-zs-representative_image_status="pending"><figure data-zs-block="representative-image-figure"><img data-zotero-agents-image-slot="representative" alt="${escapeAttribute(input.imageAltText || "Representative image")}"></figure></div>`;
                const anchor =
                  /<\/h1>/iu.exec(plannedContent) ??
                  /<div\b[^>]*data-zs-view\b[^>]*>/iu.exec(plannedContent);
                const at = anchor ? anchor.index + anchor[0].length : 0;
                plannedContent = `${plannedContent.slice(0, at)}${marker}${plannedContent.slice(at)}`;
              }
              if (input.sourceRef && artifactKind === "digest") {
                const marker = `<span data-zs-block="meta" data-zs-meta="source-attachment" data-zs-source_attachment_item_key="${escapeAttribute(input.sourceRef.key)}" data-zs-source_attachment_library_id="${input.sourceRef.libraryId}"></span>`;
                plannedContent =
                  /<[^>]*data-zs-meta\s*=\s*["']source-attachment["'][^>]*>/iu.test(
                    plannedContent,
                  )
                    ? plannedContent.replace(
                        /<[^>]*data-zs-meta\s*=\s*["']source-attachment["'][^>]*>/iu,
                        marker,
                      )
                    : `${plannedContent}${marker}`;
              }
              const discoveredPayloadSlots = payloadImageSlotKeys(
                plannedContent,
                payloadTypes,
              );
              if (
                declaredPayloadSlots.size > 0 &&
                (discoveredPayloadSlots.size !== declaredPayloadSlots.size ||
                  [...declaredPayloadSlots].some(
                    (slot) => !discoveredPayloadSlots.has(slot),
                  ) ||
                  [...discoveredPayloadSlots].some(
                    (slot) => !declaredPayloadSlots.has(slot),
                  ))
              ) {
                throw capabilityError(
                  "conflict",
                  "payload image slots do not match the note content",
                  { reason: "ambiguous_state", kind: "note" },
                );
              }
              const payloadSlotsToStrip =
                declaredPayloadSlots.size > 0
                  ? declaredPayloadSlots
                  : discoveredPayloadSlots;
              plannedContent = stripPayloadImageSlots(
                plannedContent,
                payloadTypes,
                payloadSlotsToStrip,
              );
              const payloadImageSlotNames = new Set(
                [...payloadSlotsToStrip].map((key) =>
                  key.slice(key.indexOf("\n") + 1),
                ),
              );
              const imageContent =
                input.preparedImage && artifactKind === "digest"
                  ? normalizeNoteImageContent({
                      format: "html",
                      value: plannedContent,
                      embeddedImages: [
                        {
                          slot: "representative",
                          preparedImage: input.preparedImage,
                          altText: input.imageAltText || "Representative image",
                        },
                      ],
                    })
                  : entry.embeddedImages && entry.embeddedImages.length > 0
                    ? normalizeNoteImageContent({
                        format: "html",
                        value: plannedContent,
                        embeddedImages: entry.embeddedImages.filter(
                          (image) => !payloadImageSlotNames.has(image.slot),
                        ),
                      })
                    : undefined;
              assertManagedWriteWithinLimit({
                noteKind: entry.noteKind,
                title: entry.title,
                content: plannedContent,
                payload: built.payload.value,
              });
              const preparedAuxiliaryPayloads = auxiliaryPayloads.map(
                (payload) => ({
                  payload,
                  blocks: [] as ZoteroNotePayloadBlock[],
                }),
              );
              if (input.matchingMetadata && artifactKind === "digest") {
                if (
                  auxiliaryPayloadTypes.has("literature-matching-metadata-json")
                ) {
                  throw capabilityError(
                    "conflict",
                    "matching metadata payload is duplicated",
                    { reason: "ambiguous_state", kind: "note" },
                  );
                }
                preparedAuxiliaryPayloads.push({
                  payload: {
                    payloadType: "literature-matching-metadata-json",
                    noteKind: "digest",
                    schemaVersion: "literature_matching_metadata.v1",
                    format: "json",
                    value: input.matchingMetadata,
                  },
                  blocks: [],
                });
              }
              plans.push({
                entry,
                content: plannedContent,
                payload: built.payload,
                parent: singleton.parent,
                note,
                before,
                replacement: singleton.replacement,
                beforeHtml,
                beforeTags,
                payloadBlocks: [],
                legacyPayloadBlocks: [],
                auxiliaryPayloads: preparedAuxiliaryPayloads,
                ...(imageContent || radar?.bindings.length
                  ? {
                      imageContent: imageContent?.value || plannedContent,
                      imageBindings: [
                        ...(radar?.bindings || []),
                        ...(imageContent
                          ? resolveNoteImageBindings(imageContent, scope)
                          : []),
                      ],
                    }
                  : {}),
              });
            }
            if (
              input.matchingMetadata &&
              !plans.some((plan) => plan.entry.noteKind === "digest")
            ) {
              throw capabilityError(
                "invalid_request",
                "matching metadata requires a digest entry",
                {
                  reason: "invalid_combination",
                  field: "matchingMetadata",
                },
              );
            }

            // Re-read the prepared scope immediately before the native transaction.
            // This keeps the private composition seam from applying a stale scan.
            for (const plan of plans) {
              const current = await revalidateParentSetTarget(plan);
              plan.parent = current.parent;
              plan.note = current.note;
              if (plan.note) {
                const blocks = plan.entry.migrationSourceRef
                  ? await readMigrationPayloadsBeforeWrite(plan.note, control)
                  : await listMutationPayloadBlocks(plan.note, control);
                plan.legacyPayloadBlocks = blocks;
                plan.payloadBlocks = blocks.filter(
                  (block) => block.payloadType === plan.payload.payloadType,
                );
                if (!plan.entry.migrationSourceRef) {
                  const suppliedTypes = new Set(
                    plan.auxiliaryPayloads.map(
                      ({ payload }) => payload.payloadType,
                    ),
                  );
                  for (const block of blocks) {
                    if (
                      Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
                        block.payloadType,
                      ) ||
                      suppliedTypes.has(block.payloadType)
                    ) {
                      continue;
                    }
                    const summary = await withZoteroHostSlice(control, () =>
                      canonicalTransferPayloadSummary(
                        block,
                        plan.note!,
                        blocks,
                      ),
                    );
                    plan.auxiliaryPayloads.push({
                      payload: logicalPayloadFromTransferValue({
                        summary,
                        value: transferPayloadValueFromBlock(block),
                      }),
                      blocks: [],
                    });
                  }
                }
                for (const auxiliary of plan.auxiliaryPayloads) {
                  auxiliary.blocks = blocks.filter(
                    (block) =>
                      block.payloadType === auxiliary.payload.payloadType,
                  );
                }
              }
            }

            const db = (
              resolveZotero() as unknown as {
                DB: {
                  executeTransaction: (
                    run: () => Promise<void>,
                  ) => Promise<void>;
                };
              }
            ).DB;
            // Validate the exact embedded payload envelope before allocating any
            // storage.  Parent-set execution must fail before staging when the
            // native payload budget would be exceeded.
            for (const plan of plans) {
              const payloads = [
                plan.payload,
                ...plan.auxiliaryPayloads.map((entry) => entry.payload),
              ];
              for (const payload of payloads) {
                assertManagedPayloadImageBudget({
                  payload,
                  noteId: plan.note?.id,
                  noteKey: plan.note?.key,
                  parentId: plan.parent.id,
                });
              }
            }
            const replacedArtifacts = plans.flatMap((plan) =>
              plan.replacement
                ? [
                    {
                      parent: plan.parent,
                      kind: plan.entry.noteKind,
                      ...plan.replacement,
                    },
                  ]
                : [],
            );
            const analysisParent = replacedArtifacts[0]?.parent;
            const readAnalysisSiblingBasis = () =>
              JSON.stringify(
                analysisParent
                  .getNotes()
                  .slice()
                  .sort((a, b) => a - b)
                  .map((id) => {
                    const note = resolveZotero().Items.get(id);
                    return [id, note?.version, note?.dateModified];
                  }),
              );
            let analysisSiblingBasis: string | undefined;
            let analysisRetirement: PreparedHostTrashMutation | undefined;
            const stagedParentSetPaths = new Set<string>();
            const preparedStorage = new Map<string, string>();
            try {
              // All bytes are prepared before the native transaction.  In
              // particular, do not call Attachments.importEmbeddedImage from the
              // transaction: Zotero implements that helper with its own
              // executeTransaction wrapper.
              for (const plan of plans) {
                if (plan.imageBindings?.length) {
                  const files = new Map<string, PreparedNativeAttachmentFile>();
                  for (const binding of plan.imageBindings) {
                    const bytes = new Uint8Array(
                      await binding.blob.arrayBuffer(),
                    );
                    const file = await stageNativeAttachmentFile({
                      bytes,
                      libraryId: normalizeLibraryId(plan.parent.libraryID),
                      contentType: binding.blob.type || "image/png",
                    });
                    files.set(binding.slot, file);
                    stagedParentSetPaths.add(file.stagedPath);
                    preparedStorage.set(
                      file.storagePath,
                      file.storageDirectory,
                    );
                  }
                  plan.stagedImageFiles = files;
                }
                const payloadFiles = new Map<
                  string,
                  PreparedNativeAttachmentFile
                >();
                const payloads = [
                  plan.payload,
                  ...plan.auxiliaryPayloads.map((entry) => entry.payload),
                ];
                for (const payload of payloads) {
                  const envelope = buildWorkbenchPayloadEnvelope({
                    // New notes do not have an identity until the native
                    // transaction inserts them.  The envelope identity is
                    // diagnostic only; semantic payloadHash is independent of it.
                    noteId: plan.note?.id || null,
                    noteKey: plan.note?.key || "",
                    parentId: plan.parent.id || null,
                    noteKind: payload.noteKind,
                    payloadType: payload.payloadType,
                    schemaVersion: payload.schemaVersion,
                    format: payload.format,
                    value: payload.value,
                  });
                  const file = await stageNativeAttachmentFile({
                    bytes: buildWorkbenchPayloadImageBytes(envelope),
                    libraryId: normalizeLibraryId(plan.parent.libraryID),
                    contentType: "image/png",
                  });
                  payloadFiles.set(payload.payloadType, file);
                  stagedParentSetPaths.add(file.stagedPath);
                  preparedStorage.set(file.storagePath, file.storageDirectory);
                }
                plan.stagedPayloadFiles = payloadFiles;
              }

              // Staging can yield to the runtime and therefore cannot be the
              // final admission check. Revalidate parent/note revisions and every
              // migration source payload immediately before the native write.
              if (analysisParent) {
                analysisSiblingBasis = await withZoteroHostSlice(
                  control,
                  readAnalysisSiblingBasis,
                );
              }
              for (const plan of plans) {
                await revalidateParentSetTarget(plan);
                if (plan.entry.migrationSourceRef && plan.note) {
                  const currentBlocks = await readMigrationPayloadsBeforeWrite(
                    plan.note,
                    control,
                  );
                  if (
                    migrationPayloadSourceFacts(currentBlocks) !==
                    migrationPayloadSourceFacts(plan.legacyPayloadBlocks)
                  ) {
                    throw capabilityError(
                      "conflict",
                      "migration source payload changed during staging",
                      { reason: "revision_mismatch", kind: "note" },
                    );
                  }
                }
              }
              if (replacedArtifacts.length) {
                analysisRetirement = await withZoteroHostSlice(control, () =>
                  prepareCanonicalTrashMutation({
                    operation: "trash.setItemsState",
                    operationId: input.operationId,
                    itemRefs: replacedArtifacts.map(({ ref }) => ref),
                    state: "trashed",
                  }),
                );
              }
            } catch (error) {
              await cleanupPreparedNativeAttachmentDirectories(
                preparedStorage.values(),
              );
              await cleanupStagedNoteAttachmentPaths(stagedParentSetPaths);
              if (error instanceof MutationAuthorityExecutionError) {
                throw error;
              }
              if (error instanceof ZoteroHostCapabilityError) {
                const status: "failed" | "canceled" =
                  error.code === "canceled" ? "canceled" : "failed";
                const recovery:
                  | "none"
                  | "retry_same_operation"
                  | "refresh_and_retry_new_operation" =
                  error.code === "canceled"
                    ? "none"
                    : error.retryable
                      ? "retry_same_operation"
                      : "refresh_and_retry_new_operation";
                throw new MutationAuthorityExecutionError(
                  status,
                  error.code,
                  "staging",
                  recovery,
                  error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
                  error.message,
                );
              }
              throw new MutationAuthorityExecutionError(
                "failed",
                "execution_failed",
                "staging",
                "retry_same_operation",
                { phase: "staging", recovery: "retry_same_operation" },
                error instanceof Error
                  ? error.message
                  : "managed parent set staging failed",
              );
            }
            const committedPlans: PreparedParentSetEntry[] = [];
            const payloadResults: Array<{
              plan: PreparedParentSetEntry;
              result: Awaited<ReturnType<typeof upsertNotePayloadAttachment>>;
            }> = [];
            const imageAttachments: Array<{
              plan: PreparedParentSetEntry;
              attachments: Zotero.Item[];
              storagePaths: ReadonlyMap<string, string>;
            }> = [];
            const compensate = async (
              primary: unknown,
              phase: "commit" | "verification" = "commit",
            ) => {
              const residualRefs: MutationEntityRef[] = [];
              for (const { attachments, storagePaths } of [
                ...imageAttachments,
              ].reverse()) {
                await cleanupStagedNoteAttachmentPaths(storagePaths.values());
                for (const attachment of [...attachments].reverse()) {
                  try {
                    const existing = await withZoteroHostSlice(control, () =>
                      resolveZotero().Items.getByLibraryAndKey?.(
                        normalizeLibraryId(attachment.libraryID),
                        trimText(attachment.key),
                      ),
                    );
                    if (!existing) continue;
                    await withZoteroHostSlice(control, () =>
                      brokerMutationPrimitives.attachment.remove(attachment),
                    );
                  } catch {
                    residualRefs.push({
                      kind: "item",
                      ref: canonicalItemRef(attachment),
                    });
                  }
                }
              }
              for (const { result } of [...payloadResults].reverse()) {
                if (result.attachmentStoragePath) {
                  await cleanupStagedNoteAttachmentPaths([
                    result.attachmentStoragePath,
                  ]);
                }
                if (!result.createdAttachment) continue;
                try {
                  const existing = await withZoteroHostSlice(control, () =>
                    resolveZotero().Items.getByLibraryAndKey?.(
                      result.createdAttachment!.ref.libraryId,
                      result.createdAttachment!.ref.key,
                    ),
                  );
                  if (!existing) continue;
                  await withZoteroHostSlice(control, () =>
                    brokerMutationPrimitives.attachment.remove(
                      result.createdAttachment!.item,
                    ),
                  );
                } catch {
                  residualRefs.push({
                    kind: "item",
                    ref: result.createdAttachment.ref,
                  });
                }
              }
              for (const plan of [...committedPlans].reverse()) {
                const note = plan.note;
                if (!note) continue;
                try {
                  const existing = await withZoteroHostSlice(control, () =>
                    resolveZotero().Items.getByLibraryAndKey?.(
                      normalizeLibraryId(note.libraryID),
                      trimText(note.key),
                    ),
                  );
                  if (!existing) continue;
                  if (!plan.before) {
                    await withZoteroHostSlice(control, () =>
                      brokerMutationPrimitives.note.remove(note),
                    );
                  } else {
                    await withZoteroHostSlice(control, () =>
                      brokerMutationPrimitives.note.update(
                        note,
                        plan.beforeHtml,
                      ),
                    );
                    if (plan.entry.tags !== undefined) {
                      await withZoteroHostSlice(control, () =>
                        brokerMutationPrimitives.tag.update(
                          note,
                          plan.beforeTags,
                        ),
                      );
                    }
                  }
                } catch {
                  residualRefs.push({
                    kind: "item",
                    ref: canonicalItemRef(note),
                  });
                }
              }
              if (!residualRefs.length) {
                if (primary instanceof MutationAuthorityExecutionError) {
                  throw primary;
                }
                if (primary instanceof ZoteroHostCapabilityError) {
                  const recovery:
                    | "none"
                    | "retry_same_operation"
                    | "refresh_and_retry_new_operation" =
                    primary.code === "canceled"
                      ? "none"
                      : primary.retryable
                        ? "retry_same_operation"
                        : "refresh_and_retry_new_operation";
                  throw new MutationAuthorityExecutionError(
                    primary.code === "canceled" ? "canceled" : "failed",
                    primary.code,
                    phase,
                    recovery,
                    primary.details,
                    primary.message,
                    committedPlans.map((plan) => ({
                      kind: "item",
                      ref: canonicalItemRef(plan.note!),
                    })),
                    [],
                  );
                }
              }
              throw new MutationAuthorityExecutionError(
                residualRefs.length ? "repair_required" : "failed",
                "execution_failed",
                phase === "verification" ? phase : "compensation",
                residualRefs.length ? "manual_repair" : "retry_same_operation",
                {
                  phase: residualRefs.length ? "cleanup" : phase,
                  recovery: residualRefs.length
                    ? "manual_repair"
                    : "retry_same_operation",
                  affectedCount: committedPlans.length,
                  residualCount: residualRefs.length,
                },
                phase === "verification"
                  ? "managed parent set could not be verified"
                  : primary instanceof Error
                    ? primary.message
                    : "managed parent set failed",
                committedPlans.map((plan) => ({
                  kind: "item",
                  ref: canonicalItemRef(plan.note!),
                })),
                residualRefs,
              );
            };

            try {
              // The only native DB transaction in this composition. All reads and
              // file/payload work stay outside it; native calls here are direct so
              // they do not queue a second FIFO host slice while this one is held.
              await withZoteroHostSlice(control, async () => {
                await db.executeTransaction(async () => {
                  if (
                    analysisSiblingBasis !== undefined &&
                    (readAnalysisSiblingBasis() !== analysisSiblingBasis ||
                      replacedArtifacts.some(
                        ({ ref, revision }) =>
                          canonicalNoteVersion(requireNote(ref)).revision !==
                          revision,
                      ))
                  ) {
                    throw new MutationAuthorityExecutionError(
                      "failed",
                      "conflict",
                      "read",
                      "refresh_and_retry_new_operation",
                      { reason: "revision_mismatch", kind: "note" },
                      "Analysis replacement targets changed before writing",
                    );
                  }
                  for (const plan of plans) {
                    throwIfWorkflowCallCanceled(control);
                    if (!committedPlans.includes(plan))
                      committedPlans.push(plan);
                    if (!plan.note) {
                      plan.note = await brokerMutationPrimitives.note.create({
                        content: plan.content,
                        parent: plan.parent,
                        libraryID: normalizeLibraryId(plan.parent.libraryID),
                        tags: plan.entry.tags || [],
                        collections: [],
                        transaction: { inNativeTransaction: true },
                      });
                    } else {
                      const existing = String(plan.note.getNote?.() || "");
                      const comparableExisting = stripPayloadAnchorForType(
                        existing,
                        plan.payload.payloadType,
                      );
                      const comparableDesired = stripPayloadAnchorForType(
                        plan.content,
                        plan.payload.payloadType,
                      );
                      if (comparableExisting !== comparableDesired) {
                        await brokerMutationPrimitives.note.update(
                          plan.note,
                          plan.content,
                          {
                            inNativeTransaction: true,
                          },
                        );
                      }
                      if (plan.entry.tags !== undefined) {
                        await brokerMutationPrimitives.tag.update(
                          plan.note,
                          plan.entry.tags,
                          {
                            inNativeTransaction: true,
                          },
                        );
                      }
                    }
                    if (plan.imageBindings && plan.imageContent) {
                      const staged = await importPreparedNoteImages(
                        plan.note,
                        plan.imageBindings,
                        control,
                        undefined,
                        {
                          inNativeTransaction: true,
                          stagedFiles: plan.stagedImageFiles,
                        },
                      );
                      imageAttachments.push({
                        plan,
                        attachments: staged.attachments,
                        storagePaths: staged.storagePaths,
                      });
                      plan.content = bindNoteImageSlots(
                        plan.imageContent,
                        staged.attachmentKeys,
                      );
                      await brokerMutationPrimitives.note.update(
                        plan.note,
                        plan.content,
                        { inNativeTransaction: true },
                      );
                    }
                    const primaryPayloadResult =
                      await upsertNotePayloadAttachment(
                        plan.note,
                        plan.payload,
                        plan.payloadBlocks,
                        control,
                        undefined,
                        {
                          inNativeTransaction: true,
                          stagedFile: plan.stagedPayloadFiles?.get(
                            plan.payload.payloadType,
                          ),
                          deferMigrationAttachmentCleanup: Boolean(
                            plan.entry.migrationSourceRef,
                          ),
                        },
                      );
                    payloadResults.push({ plan, result: primaryPayloadResult });
                    for (const auxiliary of plan.auxiliaryPayloads) {
                      const auxiliaryPayloadResult =
                        await upsertNotePayloadAttachment(
                          plan.note,
                          auxiliary.payload,
                          auxiliary.blocks,
                          control,
                          undefined,
                          {
                            inNativeTransaction: true,
                            stagedFile: plan.stagedPayloadFiles?.get(
                              auxiliary.payload.payloadType,
                            ),
                            deferMigrationAttachmentCleanup: Boolean(
                              plan.entry.migrationSourceRef,
                            ),
                          },
                        );
                      payloadResults.push({
                        plan,
                        result: auxiliaryPayloadResult,
                      });
                    }
                  }
                });
              });
              // A committed file owns the exact reservation used for its write.
              for (const { storagePaths } of imageAttachments) {
                for (const path of storagePaths.values()) {
                  preparedStorage.delete(path);
                }
              }
              for (const { result } of payloadResults) {
                if (result.attachmentStoragePath) {
                  preparedStorage.delete(result.attachmentStoragePath);
                }
              }
              await cleanupPreparedNativeAttachmentDirectories(
                preparedStorage.values(),
              );
            } catch (error) {
              await cleanupPreparedNativeAttachmentDirectories(
                preparedStorage.values(),
              );
              await compensate(error);
            } finally {
              await cleanupStagedNoteAttachmentPaths(stagedParentSetPaths);
            }

            // Source payloads stay available for compensation until the paired
            // canonical write has passed verification.
            const legacyPayloadRefs = new Map<string, ZoteroHostItemRefInput>();
            const legacyPayloadAttachmentKeys = new Map<
              PreparedParentSetEntry,
              Set<string>
            >();
            for (const plan of plans) {
              if (!plan.entry.migrationSourceRef) continue;
              const blocks = await listMutationPayloadBlocks(
                plan.note!,
                control,
                MIGRATION_NOTE_PAYLOAD_MAX_BYTES,
              ).catch((error) => compensate(error, "verification"));
              const canonicalBlocks = blocks.filter(
                (block) =>
                  block.payloadType === plan.payload.payloadType &&
                  block.sourceStorage === "embedded-image-attachment-v2" &&
                  block.payloadStorageVersion === 2 &&
                  logicalPayloadHashFromBlock(block) ===
                    canonicalLogicalNotePayloadHash(plan.payload),
              );
              if (canonicalBlocks.length !== 1) {
                await compensate(
                  new Error(
                    "canonical migration payload could not be verified",
                  ),
                  "verification",
                );
              }
              const keys = new Set<string>();
              legacyPayloadAttachmentKeys.set(plan, keys);
              for (const entry of payloadResults) {
                if (entry.plan !== plan || !entry.result.deferredAttachmentRef)
                  continue;
                const ref = entry.result.deferredAttachmentRef;
                legacyPayloadRefs.set(`${ref.libraryId}:${ref.key}`, ref);
                keys.add(ref.key);
              }
              for (const block of plan.legacyPayloadBlocks) {
                // Migration only replaces the semantic primary represented by
                // this plan. Auxiliary payload attachments stay untouched even
                // when they use legacy storage; they were not converted or
                // verified by this parent-set entry.
                if (
                  block.payloadType !== plan.payload.payloadType ||
                  block.payloadStorageVersion === 2 ||
                  !block.attachmentKey
                ) {
                  continue;
                }
                const ref = {
                  libraryId: normalizeLibraryId(plan.note!.libraryID),
                  key: trimText(block.attachmentKey),
                };
                if (ref.key) {
                  legacyPayloadRefs.set(`${ref.libraryId}:${ref.key}`, ref);
                  keys.add(ref.key);
                }
              }
            }
            // Verify and normalize every canonical detail before starting any
            // migration cleanup. Once cleanup begins, canonical data must remain
            // durable even if a later cleanup step needs repair.
            const notes: ManagedNoteDetailDto[] = [];
            const changes: MutationChangeDto[] = [];
            for (const plan of plans) {
              const note = plan.note!;
              let detail: NoteDetailResultDto;
              try {
                detail = await readManagedNoteDetail(
                  note,
                  { format: "html" },
                  {
                    runNativeSlice: (run) => withZoteroHostSlice(control, run),
                    checkCanceled: () => throwIfWorkflowCallCanceled(control),
                    readRevision: () => canonicalNoteVersion(note).revision,
                    ignoredMigrationPayloadAttachmentKeys:
                      legacyPayloadAttachmentKeys.get(plan),
                  },
                );
              } catch (error) {
                await compensate(error, "verification");
                throw error;
              }
              if (detail.kind !== "managed") {
                await compensate(
                  new Error(
                    "managed parent set final state could not be confirmed",
                  ),
                  "verification",
                );
              }
              notes.push(detail as ManagedNoteDetailDto);
              const planPayloadResults = payloadResults
                .filter((item) => item.plan === plan)
                .map((item) => item.result);
              const payloadResult = planPayloadResults[0];
              const after = await withZoteroHostSlice(control, () =>
                canonicalNoteVersion(note),
              );
              const noteChanged =
                !plan.before || plan.before.revision !== after.revision;
              changes.push({
                entity: { kind: "item", ref: canonicalItemRef(note) },
                effect: !plan.before
                  ? "created"
                  : noteChanged || payloadResult?.outcome !== "unchanged"
                    ? "updated"
                    : "unchanged",
                before: plan.before,
                after,
              });
              for (const result of planPayloadResults) {
                if (result.createdAttachment) {
                  changes.push({
                    entity: {
                      kind: "item",
                      ref: result.createdAttachment.ref,
                    },
                    effect: "created",
                    before: null,
                    after: result.createdAttachment.after,
                  });
                }
                if (result.removedAttachment) {
                  const removedRef = result.removedAttachment.ref;
                  changes.push({
                    entity: { kind: "item", ref: removedRef },
                    effect: "deleted",
                    before: result.removedAttachment.before,
                    after: {
                      revision: hashSynthesisContractCanonicalJson({
                        ref: removedRef,
                        state: "deleted",
                        operationId: input.operationId,
                      }),
                      state: "deleted",
                    },
                  });
                }
              }
            }
            for (const { attachments } of imageAttachments) {
              for (const attachment of attachments) {
                changes.push({
                  entity: { kind: "item", ref: canonicalItemRef(attachment) },
                  effect: "created",
                  before: null,
                  after: await withZoteroHostSlice(control, () =>
                    canonicalItemVersion(attachment),
                  ),
                });
              }
            }
            for (const plan of plans) {
              if (plan.entry.noteKind === "literature-score")
                changes.push(
                  ...(await cleanupManagedScoreRadar(
                    plan.note!,
                    plan.beforeHtml,
                    input.operationId,
                    control,
                  )),
                );
            }
            const cleanupInput =
              migrationCleanup || legacyPayloadRefs.size
                ? {
                    notes: migrationCleanup?.notes || [],
                    payloadRefs: [
                      ...(migrationCleanup?.payloadRefs || []),
                      ...legacyPayloadRefs.values(),
                    ],
                  }
                : undefined;
            let cleanupPlan: LegacyMigrationCleanupPlan | undefined;
            if (cleanupInput) {
              try {
                cleanupPlan = normalizeLegacyMigrationCleanupPlan(cleanupInput);
              } catch (error) {
                // Cleanup planning is part of the required migration tail.
                // Canonical notes have already been verified, so a bounded
                // plan failure must retain them as repair_required too.
                throw managedCleanupRepairError(error, plans, [
                  ...cleanupInput.notes.map(({ ref }) => ref),
                  ...cleanupInput.payloadRefs,
                ]);
              }
            }
            if (cleanupPlan) {
              try {
                const preparedCleanup = await prepareLegacyMigrationCleanup(
                  cleanupPlan,
                  input.operationId,
                  control,
                );
                const cleanupResult = await executeLegacyMigrationCleanupDirect(
                  preparedCleanup,
                  control,
                );
                changes.push(...cleanupResult.changes);
              } catch (error) {
                // Canonical notes are deliberately retained. The parent-set
                // authority must settle as repair_required when this required
                // migration tail cannot be completed.
                throw managedCleanupRepairError(error, plans, [
                  ...cleanupPlan.notes.map(({ ref }) => ref),
                  ...cleanupPlan.payloadRefs,
                ]);
              }
            }
            if (analysisRetirement) {
              try {
                for (const {
                  parent,
                  kind,
                  ref,
                  revision,
                } of replacedArtifacts) {
                  const children = await managedChildNotes(
                    parent,
                    kind,
                    control,
                    "replace",
                  );
                  if (
                    !children.some(
                      ({ replacement }) =>
                        replacement?.ref.key === ref.key &&
                        replacement.revision === revision,
                    )
                  ) {
                    throw capabilityError(
                      "conflict",
                      "Old analysis note changed before retirement",
                      {
                        reason: "revision_mismatch",
                        kind: "note",
                      },
                    );
                  }
                }
                const retired = await withZoteroHostSlice(control, () =>
                  executeHostTrashMutation(analysisRetirement, {
                    resolve: resolveItem,
                    version: canonicalItemVersion,
                  }),
                );
                changes.push(...retired.changes);
              } catch (error) {
                throw managedCleanupRepairError(
                  error,
                  plans,
                  replacedArtifacts.map(({ ref }) => ref),
                );
              }
            }

            const changed = changes.some(
              (change) => change.effect !== "unchanged",
            );
            return {
              outcome: changed ? "committed" : "unchanged",
              changes,
              result: {
                notes,
                ...(referencesBasis ? { referencesBasis } : {}),
                ...(dependentStale ? { dependentStale: true } : {}),
                ...(citationSnippetCompaction
                  ? { citationSnippetCompaction }
                  : {}),
              },
            };
          } catch (error) {
            if (error instanceof MutationAuthorityExecutionError) {
              throw error;
            }
            if (error instanceof ZoteroHostCapabilityError) {
              const status: "failed" | "canceled" =
                error.code === "canceled" ? "canceled" : "failed";
              const recovery:
                | "none"
                | "retry_same_operation"
                | "refresh_and_retry_new_operation" =
                error.code === "canceled"
                  ? "none"
                  : error.retryable
                    ? "retry_same_operation"
                    : "refresh_and_retry_new_operation";
              throw new MutationAuthorityExecutionError(
                status,
                error.code,
                "commit",
                recovery,
                error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
                error.message,
              );
            }
            throw error;
          }
        },
      },
    );
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError)
      throw mutationAdmissionError(error);
    throw error;
  }
}

async function callManagedOwner<T extends object>(
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ZoteroNotePayloadResourceLimitError) {
      throw capabilityError(
        "resource_limited",
        "managed note payload exceeds the Broker limit",
        { resource: "bytes", limit: error.limit },
      );
    }
    if (!(error instanceof ManagedNoteOwnerError)) throw error;
    const knownCodes = new Set<ZoteroHostCapabilityErrorCode>([
      "invalid_request",
      "invalid_ref",
      "not_found",
      "resource_limited",
      "conflict",
      "execution_failed",
    ]);
    if (knownCodes.has(error.code as ZoteroHostCapabilityErrorCode)) {
      throw capabilityError(
        error.code as ZoteroHostCapabilityErrorCode,
        error.message,
        error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
        error.retryable,
      );
    }
    throw new ZoteroManagedArtifactDiagnostic(
      error.code as ManagedArtifactDiagnosticCode,
      error.message,
      error.details,
      error.retryable,
    );
  }
}

function normalizeStatusTransitionKeys(
  values: unknown,
  field: "add" | "remove",
) {
  if (values === undefined) return [];
  if (!Array.isArray(values)) {
    throw capabilityError("invalid_request", "status key list is invalid", {
      reason: "invalid_type",
      field,
      operation: "statusTags.transition",
    });
  }
  const keys = Array.from(new Set(values.map((value) => trimText(value))));
  if (keys.length > 16) {
    throw capabilityError("resource_limited", "status key list is too large", {
      resource: "entries",
      limit: 16,
      observed: keys.length,
    });
  }
  if (keys.some((key) => !isBuiltinStatusKey(key))) {
    throw capabilityError("invalid_request", "status key is invalid", {
      reason: "unsupported_value",
      field,
      operation: "statusTags.transition",
    });
  }
  return keys as Array<Parameters<typeof getBuiltinStatusTag>[0]>;
}

async function executeStatusTagTransition(
  request: StatusTagTransitionRequestDto,
  scope: ZoteroHostMutationCallerScope,
  control?: WorkflowCallControl,
  semanticInput?: JsonValue,
  beforeEffect?: CanonicalMutationEffectGuard,
): Promise<MutationExecutionResult<StatusTagTransitionResultDto>> {
  const operationId = trimText(request.operationId, 129);
  const itemRef = canonicalItemRef(request.itemRef);
  const addKeys = normalizeStatusTransitionKeys(request.add, "add");
  const removeKeys = normalizeStatusTransitionKeys(request.remove, "remove");
  if (
    !operationId ||
    operationId.length > 128 ||
    (!addKeys.length && !removeKeys.length)
  ) {
    throw capabilityError("invalid_request", "status transition is empty", {
      reason: "missing_field",
      field: "add|remove",
      operation: "statusTags.transition",
    });
  }
  if (addKeys.some((key) => removeKeys.includes(key))) {
    throw capabilityError("invalid_request", "status add/remove sets overlap", {
      reason: "invalid_combination",
      operation: "statusTags.transition",
    });
  }
  const normalized = {
    operationId,
    itemRef,
    add: addKeys,
    remove: removeKeys,
  };
  try {
    return await executeReservedMutation({
      scope,
      operationId,
      operation: "statusTags.transition",
      semanticInput: semanticInput || (normalized as unknown as JsonValue),
      control,
      async preflight() {
        await withZoteroHostSlice(control, () => {
          const item = requireItem(itemRef, "status item");
          failClosedMutationTags(item, itemRef);
        });
      },
      async execute() {
        const { item, before, current } = await withZoteroHostSlice(
          control,
          async () => {
            await beforeEffect?.("read");
            const item = requireItem(itemRef, "status item");
            return {
              item,
              before: canonicalItemVersion(item),
              current: failClosedMutationTags(item, itemRef),
            };
          },
        );
        const addTags = addKeys.map(getBuiltinStatusTag);
        const removeTags = removeKeys.map(getBuiltinStatusTag);
        const added = addTags.filter((tag) => !current.includes(tag));
        const removed = removeTags.filter((tag) => current.includes(tag));
        const unchanged = [
          ...addTags.filter((tag) => current.includes(tag)),
          ...removeTags.filter((tag) => !current.includes(tag)),
        ];
        const next = current
          .filter((tag) => !removed.includes(tag as any))
          .concat(added)
          .sort();
        const changed = added.length + removed.length > 0;
        if (changed) {
          try {
            await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              return brokerMutationPrimitives.tag.update(item, next);
            });
          } catch (error) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "execution_failed",
              "commit",
              "retry_same_operation",
              { phase: "commit", recovery: "retry_same_operation" },
              error instanceof Error
                ? error.message
                : "status transition failed",
              [{ kind: "item", ref: itemRef }],
            );
          }
        }
        const { afterItem, after } = await withZoteroHostSlice(control, () => {
          const afterItem = requireItem(itemRef, "status item");
          let finalTags: string[];
          try {
            finalTags = canonicalTags(afterItem);
          } catch {
            throw new MutationAuthorityExecutionError(
              "unknown",
              "execution_failed",
              "verification",
              "reconcile",
              { phase: "verification", recovery: "reconcile" },
              "status transition final tags could not be read completely",
              [{ kind: "item", ref: itemRef }],
            );
          }
          if (
            addTags.some((tag) => !finalTags.includes(tag)) ||
            removeTags.some((tag) => finalTags.includes(tag))
          ) {
            throw new MutationAuthorityExecutionError(
              "unknown",
              "execution_failed",
              "verification",
              "reconcile",
              { phase: "verification", recovery: "reconcile" },
              "status transition final state could not be confirmed",
              [{ kind: "item", ref: itemRef }],
            );
          }
          return { afterItem, after: canonicalItemVersion(afterItem) };
        });
        return {
          outcome: changed ? "committed" : "unchanged",
          changes: [
            {
              entity: { kind: "item", ref: itemRef },
              effect: changed ? "updated" : "unchanged",
              before,
              after,
            },
          ],
          result: {
            itemRef,
            added,
            removed,
            unchanged,
            revision: after.revision,
          },
        };
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

function canonicalNoteResult(note: Zotero.Item) {
  const dto = serializeNote(note);
  return {
    ...dto,
    ref: { libraryId: dto.libraryId, key: dto.key },
    revision: canonicalNoteVersion(note).revision,
  };
}

function canonicalNoteVersion(note: Zotero.Item) {
  const base = canonicalItemVersion(note);
  return {
    ...base,
    revision: hashSynthesisContractCanonicalJson({
      baseRevision: base.revision,
      content: String(note.getNote?.() || ""),
    }),
  };
}

type NotePayloadDomainRequest = Omit<
  NotePayloadUpsertRequestDto,
  "operationId"
> & { operationId?: string };

function normalizeLogicalNotePayloadRequest(
  request: NotePayloadDomainRequest,
): LogicalNotePayloadDto {
  const requestKeys = Object.keys(request as object);
  const unexpectedRequestKey = requestKeys.find(
    (key) => key !== "operationId" && key !== "noteRef" && key !== "payload",
  );
  if (unexpectedRequestKey || !request.payload) {
    throw capabilityError("invalid_request", "payload request is invalid", {
      reason: "invalid_schema",
      field: unexpectedRequestKey || "payload",
      operation: "notes.upsertPayload",
    });
  }
  const raw = request.payload as unknown as Record<string, unknown>;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw capabilityError("invalid_request", "logical payload is invalid", {
      reason: "invalid_type",
      field: "payload",
      operation: "notes.upsertPayload",
    });
  }
  const keys = Object.keys(raw);
  const unexpected = keys.find(
    (key) =>
      key !== "payloadType" &&
      key !== "noteKind" &&
      key !== "schemaVersion" &&
      key !== "format" &&
      key !== "value",
  );
  if (unexpected || keys.length !== 5) {
    throw capabilityError("invalid_request", "logical payload is invalid", {
      reason: "invalid_schema",
      field: unexpected ? `payload.${unexpected}` : "payload",
      operation: "notes.upsertPayload",
    });
  }
  const payloadType = String(raw.payloadType || "").trim();
  const noteKind = String(raw.noteKind || "").trim();
  const schemaVersion = String(raw.schemaVersion || "").trim();
  const format = raw.format;
  if (!NOTE_PAYLOAD_TYPE_RE.test(payloadType)) {
    throw capabilityError("invalid_request", "payload type is invalid", {
      reason: "invalid_value",
      field: "payload.payloadType",
      operation: "notes.upsertPayload",
    });
  }
  if (
    !noteKind ||
    noteKind.length > 80 ||
    !schemaVersion ||
    schemaVersion.length > 200
  ) {
    throw capabilityError("invalid_request", "payload identity is invalid", {
      reason: "invalid_value",
      field:
        !noteKind || noteKind.length > 80
          ? "payload.noteKind"
          : "payload.schemaVersion",
      operation: "notes.upsertPayload",
    });
  }
  if (format !== "json" && format !== "markdown" && format !== "text") {
    throw capabilityError("invalid_request", "payload format is invalid", {
      reason: "invalid_value",
      field: "payload.format",
      operation: "notes.upsertPayload",
    });
  }
  if (
    (format === "markdown" || format === "text") &&
    typeof raw.value !== "string"
  ) {
    throw capabilityError("invalid_request", "payload value is invalid", {
      reason: "invalid_type",
      field: "payload.value",
      operation: "notes.upsertPayload",
    });
  }
  let serialized: string;
  if (format === "json") {
    try {
      assertJsonValue(raw.value, "payload.value");
      serialized = JSON.stringify(raw.value);
    } catch {
      throw capabilityError("invalid_request", "payload value is invalid", {
        reason: "invalid_type",
        field: "payload.value",
        operation: "notes.upsertPayload",
      });
    }
  } else {
    serialized = raw.value as string;
  }
  const bytes = new TextEncoder().encode(serialized).byteLength;
  if (bytes > NOTE_PAYLOAD_MAX_BYTES) {
    throw capabilityError(
      "resource_limited",
      "note payload exceeds the limit",
      {
        resource: "bytes",
        limit: NOTE_PAYLOAD_MAX_BYTES,
        observed: bytes,
      },
    );
  }
  return {
    payloadType,
    noteKind,
    schemaVersion,
    format,
    value: raw.value as JsonValue,
  };
}

type ResolvedNoteImageBinding = {
  slot: string;
  blob: Blob;
};

type NativeAttachmentImport = {
  attachment: Zotero.Item;
  storagePath: string;
  storageDirectory: string;
};

type PreparedNativeAttachmentFile = Readonly<{
  key: string;
  filename: string;
  contentType: string;
  storageDirectory: string;
  storagePath: string;
  stagedPath: string;
}>;

function stagedNoteFileId() {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } })
    .crypto;
  if (typeof crypto?.randomUUID === "function") {
    return crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`.slice(
    0,
    16,
  );
}

async function stageNoteAttachmentBytes(bytes: Uint8Array) {
  const directory = joinPath(
    getRuntimePersistencePaths().tmpDir,
    "mnp",
    stagedNoteFileId(),
  );
  await ensureRuntimeDirectory(directory);
  const path = joinPath(directory, `${stagedNoteFileId()}.bin`);
  await writeRuntimeBytes(path, bytes, { overwrite: false });
  return path;
}

function generateNativeAttachmentKey(zotero: typeof Zotero) {
  const utilities = zotero as typeof Zotero & {
    DataObjectUtilities?: { generateKey?: () => string };
    Utilities?: { generateObjectKey?: () => string };
    randomString?: (length: number) => string;
  };
  const generators = [
    utilities.DataObjectUtilities?.generateKey,
    utilities.Utilities?.generateObjectKey,
    utilities.randomString ? () => utilities.randomString!(8) : undefined,
  ].filter(
    (generator): generator is () => string => typeof generator === "function",
  );
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const generated = String(
      generators[attempt % Math.max(1, generators.length)]?.() ||
        Math.random().toString(36).slice(2, 10),
    )
      .trim()
      .toUpperCase();
    if (/^[A-Z0-9]{8}$/.test(generated)) return generated;
  }
  throw new MutationAuthorityExecutionError(
    "failed",
    "unavailable",
    "staging",
    "retry_same_operation",
    { reason: "capability", kind: "attachment" },
    "Zotero attachment key generation is unavailable",
  );
}

async function prepareNativeAttachmentFile(args: {
  stagedPath: string;
  libraryId: number;
  contentType: string;
}): Promise<PreparedNativeAttachmentFile> {
  const zotero = resolveZotero() as typeof Zotero & {
    Attachments?: typeof Zotero.Attachments & {
      getStorageDirectoryByLibraryAndKey?: (
        libraryId: number,
        key: string,
      ) => { path?: string };
    };
  };
  const attachments = zotero.Attachments;
  if (typeof attachments?.getStorageDirectoryByLibraryAndKey !== "function") {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "staging",
      "retry_same_operation",
      { reason: "capability", kind: "attachment" },
      "Zotero attachment storage directory support is unavailable",
    );
  }
  const normalizedType = String(args.contentType || "image/png")
    .trim()
    .toLowerCase();
  const extension = normalizedType === "image/jpeg" ? "jpg" : "png";
  const filename = `image.${extension}`;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const key = generateNativeAttachmentKey(zotero);
    const storageDirectory = String(
      attachments.getStorageDirectoryByLibraryAndKey(args.libraryId, key)
        ?.path || "",
    ).trim();
    if (!storageDirectory || (await runtimePathExists(storageDirectory))) {
      continue;
    }
    const storagePath = joinPath(storageDirectory, filename);
    try {
      await ensureRuntimeDirectory(storageDirectory);
      await copyRuntimeFile({
        sourcePath: args.stagedPath,
        targetPath: storagePath,
      });
      return {
        key,
        filename,
        contentType: normalizedType,
        storageDirectory,
        storagePath,
        stagedPath: args.stagedPath,
      };
    } catch (error) {
      try {
        await removeRuntimePath(storageDirectory);
      } catch {
        // Preserve the staging error; the caller reports residual files.
      }
      if (attempt === 15) throw error;
    }
  }
  throw new MutationAuthorityExecutionError(
    "failed",
    "conflict",
    "staging",
    "refresh_and_retry_new_operation",
    { reason: "ambiguous_state", kind: "attachment" },
    "unable to reserve a unique Zotero attachment storage key",
  );
}

async function stageNativeAttachmentFile(args: {
  bytes: Uint8Array;
  libraryId: number;
  contentType: string;
}): Promise<PreparedNativeAttachmentFile> {
  let stagedPath: string;
  try {
    stagedPath = await stageNoteAttachmentBytes(args.bytes);
  } catch (error) {
    if (error instanceof MutationAuthorityExecutionError) throw error;
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "staging",
      "retry_same_operation",
      { phase: "staging", recovery: "retry_same_operation" },
      "managed-note temporary payload staging failed",
    );
  }
  try {
    return await prepareNativeAttachmentFile({ ...args, stagedPath });
  } catch (error) {
    await cleanupStagedNoteAttachmentPaths([stagedPath]);
    if (error instanceof MutationAuthorityExecutionError) throw error;
    throw new MutationAuthorityExecutionError(
      "failed",
      "execution_failed",
      "staging",
      "retry_same_operation",
      { phase: "staging", recovery: "retry_same_operation" },
      "managed-note Zotero storage preparation failed",
    );
  }
}

async function cleanupPreparedNativeAttachmentDirectories(
  directories: Iterable<string>,
) {
  for (const directory of directories) {
    try {
      await removeRuntimePath(directory);
    } catch {
      // The durable mutation result keeps the primary failure.
    }
  }
}

function runtimeDirectoryForPath(path: string) {
  const separator = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return separator > 0 ? path.slice(0, separator) : "";
}

async function cleanupStagedNoteAttachmentPaths(paths: Iterable<string>) {
  for (const path of paths) {
    try {
      await removeRuntimePath(path);
      const parent = runtimeDirectoryForPath(path);
      if (parent) await removeRuntimePath(parent);
    } catch {
      // Staging cleanup is best-effort; the mutation's primary failure remains
      // the durable authority error.
    }
  }
}

async function importPreparedNoteImageInNativeTransaction(
  note: Zotero.Item,
  args: {
    preparedFile: PreparedNativeAttachmentFile;
  },
): Promise<NativeAttachmentImport> {
  const zotero = resolveZotero();
  const attachment = new zotero.Item("attachment");
  (attachment as unknown as { libraryID: number }).libraryID =
    normalizeLibraryId(note.libraryID);
  (attachment as unknown as { parentID: number }).parentID = note.id;
  (attachment as unknown as { _key: string })._key = args.preparedFile.key;
  (attachment as unknown as { attachmentLinkMode: number }).attachmentLinkMode =
    zotero.Attachments.LINK_MODE_EMBEDDED_IMAGE ?? 4;
  (attachment as unknown as { attachmentPath: string }).attachmentPath =
    `storage:${args.preparedFile.filename}`;
  (
    attachment as unknown as { attachmentContentType: string }
  ).attachmentContentType = args.preparedFile.contentType;
  const save = (attachment as unknown as { save?: () => Promise<unknown> })
    .save;
  if (typeof save !== "function") {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "staging",
      "retry_same_operation",
      { reason: "capability", kind: "attachment" },
      "Zotero item save is unavailable inside a native transaction",
    );
  }
  await save.call(attachment);
  return {
    attachment,
    storagePath: args.preparedFile.storagePath,
    storageDirectory: args.preparedFile.storageDirectory,
  };
}

function resolveNoteImageBindings(
  content: ReturnType<typeof normalizeNoteContentInput>,
  scope: ZoteroHostNoteMutationCallerScope,
): ResolvedNoteImageBinding[] {
  if (content.bindings.size === 0) return [];
  if (!scope.preparedImages) {
    throw capabilityError(
      "unavailable",
      "prepared-image owner is unavailable",
      {
        reason: "capability",
        kind: "prepared_image",
      },
    );
  }
  return [...content.bindings].map(([slot, binding]) => {
    const resolved = scope.preparedImages?.resolve(binding.preparedImage);
    if (!resolved?.blob) {
      throw capabilityError("invalid_ref", "prepared image is invalid", {
        kind: "prepared_image",
        reason: "forged",
      });
    }
    if (
      resolved.blob.type !== "image/jpeg" &&
      resolved.blob.type !== "image/png"
    ) {
      throw capabilityError("invalid_ref", "prepared image has invalid MIME", {
        kind: "prepared_image",
        reason: "wrong_kind",
      });
    }
    return { slot, blob: resolved.blob };
  });
}

async function cleanupNoteMutationItems(
  items: Zotero.Item[],
  control?: WorkflowCallControl,
) {
  const residualRefs: MutationEntityRef[] = [];
  for (const item of [...items].reverse()) {
    try {
      await withZoteroHostSlice(control, () =>
        brokerMutationPrimitives.item.remove(item),
      );
    } catch {
      const key = trimText(item.key);
      if (key) {
        residualRefs.push({
          kind: "item",
          ref: {
            libraryId: normalizeLibraryId(item.libraryID),
            key,
          },
        });
      }
    }
  }
  return residualRefs;
}

async function importPreparedNoteImages(
  note: Zotero.Item,
  bindings: ResolvedNoteImageBinding[],
  control?: WorkflowCallControl,
  beforeEffect?: CanonicalMutationEffectGuard,
  options: {
    inNativeTransaction?: boolean;
    stagedFiles?: ReadonlyMap<string, PreparedNativeAttachmentFile>;
  } = {},
) {
  const native = <T>(run: () => Promise<T> | T) =>
    options.inNativeTransaction
      ? Promise.resolve().then(run)
      : withZoteroHostSlice(control, run);
  const zotero = resolveZotero();
  if (
    !options.inNativeTransaction &&
    typeof zotero.Attachments?.importEmbeddedImage !== "function"
  ) {
    throw new MutationAuthorityExecutionError(
      "failed",
      "unavailable",
      "staging",
      "retry_same_operation",
      { reason: "capability", kind: "attachment" },
      "Zotero embedded image import is unavailable",
    );
  }
  const attachments: Zotero.Item[] = [];
  const attachmentKeys = new Map<string, string>();
  const storagePaths = new Map<string, string>();
  try {
    for (const binding of bindings) {
      const imported = await native(async () => {
        await beforeEffect?.("effect");
        if (options.inNativeTransaction) {
          const preparedFile = options.stagedFiles?.get(binding.slot);
          if (!preparedFile) {
            throw new MutationAuthorityExecutionError(
              "failed",
              "unavailable",
              "staging",
              "retry_same_operation",
              { reason: "capability", kind: "attachment" },
              "native embedded image staging is missing",
            );
          }
          return importPreparedNoteImageInNativeTransaction(note, {
            preparedFile,
          });
        }
        const attachment = await zotero.Attachments.importEmbeddedImage({
          blob: binding.blob,
          parentItemID: note.id,
        });
        return { attachment, storagePath: "", storageDirectory: "" };
      });
      const attachment = imported.attachment;
      beforeEffect?.markWritten([
        {
          kind: "item",
          ref: {
            libraryId: normalizeLibraryId(note.libraryID),
            key: trimText(note.key),
          },
        },
      ]);
      const key = trimText(attachment?.key);
      if (!key) throw new Error("embedded image attachment has no key");
      attachments.push(attachment);
      attachmentKeys.set(binding.slot, key);
      if (imported.storagePath)
        storagePaths.set(binding.slot, imported.storagePath);
    }
    return { attachments, attachmentKeys, storagePaths };
  } catch (error) {
    await cleanupStagedNoteAttachmentPaths(storagePaths.values());
    const residualRefs: MutationEntityRef[] = [];
    for (const attachment of [...attachments].reverse()) {
      try {
        await native(() =>
          brokerMutationPrimitives.item.remove(attachment, {
            inNativeTransaction: options.inNativeTransaction,
          }),
        );
      } catch {
        residualRefs.push({
          kind: "item",
          ref: canonicalItemRef(attachment),
        });
      }
    }
    throw new MutationAuthorityExecutionError(
      residualRefs.length ? "repair_required" : "failed",
      "execution_failed",
      "staging",
      residualRefs.length ? "manual_repair" : "retry_same_operation",
      {
        phase: "staging",
        recovery: residualRefs.length
          ? "manual_repair"
          : "retry_same_operation",
        affectedCount: attachments.length,
        residualCount: residualRefs.length,
      },
      error instanceof Error ? error.message : "embedded image staging failed",
      attachments.map((attachment) => ({
        kind: "item" as const,
        ref: {
          libraryId: normalizeLibraryId(attachment.libraryID),
          key: trimText(attachment.key),
        },
      })),
      residualRefs,
    );
  }
}

async function executeNoteMutation(
  request:
    | NoteCreateRequestDto
    | NoteUpdateContentRequestDto
    | NoteRemoveRequestDto
    | NotePayloadUpsertRequestDto,
  operation:
    | "notes.create"
    | "notes.updateContent"
    | "notes.remove"
    | "notes.upsertPayload",
  scope: ZoteroHostNoteMutationCallerScope,
  control?: WorkflowCallControl,
  semanticInput?: JsonValue,
  beforeEffect?: CanonicalMutationEffectGuard,
): Promise<MutationExecutionResult<JsonObject>> {
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation,
    });
  }
  const noteCreate =
    operation === "notes.create"
      ? resolveNoteCreateRequest(request as NoteCreateRequestDto)
      : null;
  const noteContent =
    operation === "notes.create" || operation === "notes.updateContent"
      ? normalizeNoteContentInput(
          (request as NoteCreateRequestDto | NoteUpdateContentRequestDto)
            .content,
        )
      : null;
  const resolvedImages = noteContent
    ? resolveNoteImageBindings(noteContent, scope)
    : [];
  const logicalPayload =
    operation === "notes.upsertPayload"
      ? normalizeLogicalNotePayloadRequest(
          request as NotePayloadUpsertRequestDto,
        )
      : null;
  if (logicalPayload) {
    const note = await withZoteroHostSlice(control, () =>
      requireNote(
        canonicalItemRef((request as NotePayloadUpsertRequestDto).noteRef),
      ),
    );
    const matches = (await listMutationPayloadBlocks(note, control)).filter(
      (block) => block.payloadType === logicalPayload.payloadType,
    );
    if (matches.length > 1) {
      throw capabilityError("conflict", "note payload is ambiguous", {
        reason: "ambiguous_state",
        kind: "note",
      });
    }
  }
  const normalized = (noteCreate
    ? {
        operationId,
        placement: noteCreate.placement,
        content: (request as NoteCreateRequestDto).content,
        initialTags: noteCreate.initialTags,
      }
    : { ...request, operationId }) as unknown as JsonObject;
  assertWorkflowHostStrictJsonValue(normalized);
  try {
    return await executeReservedMutation<JsonObject>({
      scope,
      operationId,
      operation,
      semanticInput: semanticInput || normalized,
      control,
      preflight: () =>
        preflightCanonicalMutationDomain(
          { ...request, operation } as MutationExecuteRequest,
          scope,
          control,
        ),
      async execute() {
        if (operation === "notes.create") {
          const content = noteContent as NonNullable<typeof noteContent>;
          let note: Zotero.Item;
          try {
            note = await withZoteroHostSlice(control, async () => {
              await beforeEffect?.("effect");
              const created = await brokerMutationPrimitives.note.create({
                content: content.value,
                parent: noteCreate!.parent,
                libraryID: noteCreate!.libraryId,
                tags: noteCreate!.initialTags,
                collections: noteCreate!.collections,
              });
              beforeEffect?.markWritten(
                noteCreate!.placement.kind === "child"
                  ? [
                      {
                        kind: "item",
                        ref: noteCreate!.placement.parentRef,
                      },
                    ]
                  : (noteCreate!.placement.collectionRefs || []).map((ref) => ({
                      kind: "collection",
                      ref,
                    })),
              );
              return created;
            });
          } catch (error) {
            throw new MutationAuthorityExecutionError(
              "unknown",
              "execution_failed",
              "commit",
              "reconcile",
              { phase: "commit", recovery: "reconcile" },
              error instanceof Error ? error.message : "note create failed",
            );
          }
          let attachments: Zotero.Item[] = [];
          if (resolvedImages.length > 0) {
            try {
              const staged = await importPreparedNoteImages(
                note,
                resolvedImages,
                control,
                beforeEffect,
              );
              attachments = staged.attachments;
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                await brokerMutationPrimitives.note.update(
                  note,
                  bindNoteImageSlots(content.value, staged.attachmentKeys),
                );
                beforeEffect?.markWritten([
                  { kind: "item", ref: canonicalItemRef(note) },
                ]);
              });
            } catch (error) {
              const residualRefs = await cleanupNoteMutationItems(
                [...attachments, note],
                control,
              );
              if (error instanceof MutationAuthorityExecutionError) {
                if (residualRefs.length === 0) throw error;
                throw new MutationAuthorityExecutionError(
                  "repair_required",
                  error.code,
                  error.phase,
                  "manual_repair",
                  error.details,
                  error.message,
                  error.affectedRefs,
                  [...error.residualRefs, ...residualRefs],
                );
              }
              throw new MutationAuthorityExecutionError(
                residualRefs.length ? "repair_required" : "failed",
                "execution_failed",
                "commit",
                residualRefs.length ? "manual_repair" : "retry_same_operation",
                {
                  phase: "commit",
                  recovery: residualRefs.length
                    ? "manual_repair"
                    : "retry_same_operation",
                  affectedCount: attachments.length + 1,
                  residualCount: residualRefs.length,
                },
                error instanceof Error
                  ? error.message
                  : "note image commit failed",
                [],
                residualRefs,
              );
            }
          }
          const committed = await withZoteroHostSlice(control, () => {
            const ref = {
              libraryId: normalizeLibraryId(note.libraryID),
              key: trimText(note.key),
            };
            const committedNote = requireNote(ref);
            return {
              ref,
              committedNote,
              after: canonicalNoteVersion(committedNote),
              noteResult: canonicalNoteResult(committedNote),
              attachmentVersions: attachments.map((attachment) => ({
                entity: {
                  kind: "item" as const,
                  ref: {
                    libraryId: normalizeLibraryId(attachment.libraryID),
                    key: trimText(attachment.key),
                  },
                },
                effect: "created" as const,
                before: null,
                after: canonicalItemVersion(attachment),
              })),
            };
          });
          return {
            outcome: "committed",
            changes: [
              {
                entity: { kind: "item", ref: committed.ref },
                effect: "created",
                before: null,
                after: committed.after,
              },
              ...committed.attachmentVersions,
            ],
            result: strictJsonObject({
              note: committed.noteResult,
            }),
          };
        }

        const noteRef = canonicalItemRef(
          (
            request as
              | NoteUpdateContentRequestDto
              | NoteRemoveRequestDto
              | NotePayloadUpsertRequestDto
          ).noteRef,
        );
        const { note, before } = await withZoteroHostSlice(
          control,
          async () => {
            await beforeEffect?.("read");
            const note = requireNote(noteRef);
            return {
              note,
              before: canonicalNoteVersion(note),
            };
          },
        );

        if (operation === "notes.updateContent") {
          const contentInput = noteContent as NonNullable<typeof noteContent>;
          let content = contentInput.value;
          let attachments: Zotero.Item[] = [];
          if (resolvedImages.length > 0) {
            const staged = await importPreparedNoteImages(
              note,
              resolvedImages,
              control,
              beforeEffect,
            );
            attachments = staged.attachments;
            content = bindNoteImageSlots(content, staged.attachmentKeys);
          }
          const current = await withZoteroHostSlice(control, () =>
            trimText(note.getNote?.(), NOTE_HTML_INPUT_LIMIT),
          );
          const oldManagedImageKeys = managedNoteImageKeys(current);
          const retainedImageKeys = managedNoteImageKeys(content);
          const changed = current !== content;
          if (changed) {
            try {
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                return brokerMutationPrimitives.note.update(note, content);
              });
            } catch (error) {
              const residualRefs = await cleanupNoteMutationItems(
                attachments,
                control,
              );
              throw new MutationAuthorityExecutionError(
                residualRefs.length ? "repair_required" : "failed",
                "execution_failed",
                "commit",
                residualRefs.length ? "manual_repair" : "retry_same_operation",
                {
                  phase: "commit",
                  recovery: residualRefs.length
                    ? "manual_repair"
                    : "retry_same_operation",
                  affectedCount: attachments.length,
                  residualCount: residualRefs.length,
                },
                error instanceof Error ? error.message : "note update failed",
                [{ kind: "item", ref: noteRef }],
                residualRefs,
              );
            }
          }
          const removedImageChanges: MutationChangeDto[] = [];
          if (changed) {
            for (const key of oldManagedImageKeys) {
              if (retainedImageKeys.has(key)) continue;
              const attachment = await withZoteroHostSlice(
                control,
                () =>
                  resolveZotero().Items.getByLibraryAndKey?.(
                    normalizeLibraryId(note.libraryID),
                    key,
                  ) || null,
              );
              if (!attachment) continue;
              const { attachmentRef, attachmentBefore } =
                await withZoteroHostSlice(control, () => ({
                  attachmentRef: {
                    libraryId: normalizeLibraryId(attachment!.libraryID),
                    key,
                  },
                  attachmentBefore: canonicalItemVersion(attachment!),
                }));
              try {
                await withZoteroHostSlice(control, () =>
                  brokerMutationPrimitives.item.remove(attachment!),
                );
              } catch (error) {
                throw new MutationAuthorityExecutionError(
                  "repair_required",
                  "execution_failed",
                  "cleanup",
                  "manual_repair",
                  {
                    phase: "cleanup",
                    recovery: "manual_repair",
                    affectedCount: 1 + attachments.length,
                    residualCount: 1,
                  },
                  error instanceof Error
                    ? error.message
                    : "old embedded image cleanup failed",
                  [
                    { kind: "item", ref: noteRef },
                    ...attachments.map((created) => ({
                      kind: "item" as const,
                      ref: {
                        libraryId: normalizeLibraryId(created.libraryID),
                        key: trimText(created.key),
                      },
                    })),
                  ],
                  [{ kind: "item", ref: attachmentRef }],
                );
              }
              removedImageChanges.push({
                entity: { kind: "item", ref: attachmentRef },
                effect: "deleted",
                before: attachmentBefore,
                after: {
                  revision: hashSynthesisContractCanonicalJson({
                    ref: attachmentRef,
                    state: "deleted",
                    operationId,
                  }),
                  state: "deleted",
                },
              });
            }
          }
          const { after, attachmentVersions, noteResult } =
            await withZoteroHostSlice(control, () => {
              const afterNote = requireNote(noteRef);
              if (
                trimText(afterNote.getNote?.(), NOTE_HTML_INPUT_LIMIT) !==
                content
              ) {
                throw new MutationAuthorityExecutionError(
                  "unknown",
                  "execution_failed",
                  "verification",
                  "reconcile",
                  { phase: "verification", recovery: "reconcile" },
                  "note content final state could not be confirmed",
                  [{ kind: "item", ref: noteRef }],
                );
              }
              return {
                afterNote,
                after: canonicalNoteVersion(afterNote),
                noteResult: canonicalNoteResult(afterNote),
                attachmentVersions: attachments.map((attachment) => ({
                  entity: {
                    kind: "item" as const,
                    ref: {
                      libraryId: normalizeLibraryId(attachment.libraryID),
                      key: trimText(attachment.key),
                    },
                  },
                  effect: "created" as const,
                  before: null,
                  after: canonicalItemVersion(attachment),
                })),
              };
            });
          return {
            outcome: changed ? "committed" : "unchanged",
            changes: [
              {
                entity: { kind: "item", ref: noteRef },
                effect: changed ? "updated" : "unchanged",
                before,
                after,
              },
              ...attachmentVersions,
              ...removedImageChanges,
            ],
            result: strictJsonObject({ note: noteResult }),
          };
        }

        if (operation === "notes.remove") {
          await withZoteroHostSlice(control, async () => {
            await beforeEffect?.("effect");
            return brokerMutationPrimitives.note.remove(note);
          });
          const after = {
            revision: hashSynthesisContractCanonicalJson({
              ref: noteRef,
              state: "deleted",
              operationId,
            }),
            state: "deleted" as const,
          };
          return {
            outcome: "committed",
            changes: [
              {
                entity: { kind: "item", ref: noteRef },
                effect: "deleted",
                before,
                after,
              },
            ],
            result: strictJsonObject({
              noteRef,
              outcome: "permanently_deleted",
            }),
          };
        }

        let payloadResult: Awaited<
          ReturnType<typeof upsertNotePayloadAttachment>
        >;
        try {
          const matches = (
            await listMutationPayloadBlocks(note, control)
          ).filter(
            (block) => block.payloadType === logicalPayload!.payloadType,
          );
          payloadResult = await upsertNotePayloadAttachment(
            note,
            logicalPayload!,
            matches,
            control,
            beforeEffect,
          );
        } catch (error) {
          if (error instanceof MutationAuthorityExecutionError) throw error;
          throw new MutationAuthorityExecutionError(
            "failed",
            "execution_failed",
            "commit",
            "retry_same_operation",
            { phase: "commit", recovery: "retry_same_operation" },
            error instanceof Error
              ? error.message
              : "note payload upsert failed",
            [{ kind: "item", ref: noteRef }],
          );
        }
        const noteChanged = payloadResult.outcome !== "unchanged";
        const { after, noteResult, attachmentChanges } =
          await withZoteroHostSlice(control, () => {
            const afterNote = requireNote(noteRef);
            const attachmentChanges: MutationChangeDto[] = [];
            if (payloadResult.createdAttachment) {
              attachmentChanges.push({
                entity: {
                  kind: "item" as const,
                  ref: payloadResult.createdAttachment.ref,
                },
                effect: "created" as const,
                before: null,
                after: payloadResult.createdAttachment.after,
              });
            }
            if (payloadResult.removedAttachment) {
              const removedRef = payloadResult.removedAttachment.ref;
              attachmentChanges.push({
                entity: {
                  kind: "item" as const,
                  ref: removedRef,
                },
                effect: "deleted" as const,
                before: payloadResult.removedAttachment.before,
                after: {
                  revision: hashSynthesisContractCanonicalJson({
                    ref: removedRef,
                    state: "deleted",
                    operationId,
                  }),
                  state: "deleted" as const,
                },
              });
            }
            return {
              after: canonicalNoteVersion(afterNote),
              noteResult: canonicalNoteSummaryDto(afterNote),
              attachmentChanges,
            };
          });
        return {
          outcome: noteChanged ? "committed" : "unchanged",
          changes: [
            {
              entity: { kind: "item", ref: noteRef },
              effect: noteChanged ? "updated" : "unchanged",
              before,
              after,
            },
            ...attachmentChanges,
          ],
          result: strictJsonObject({
            note: noteResult,
            payload: payloadResult.payload,
            outcome: payloadResult.outcome,
          }),
        };
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

function requireAttachment(ref: ZoteroHostItemRefInput) {
  const attachment = requireItem(ref, "attachment");
  if (!attachment.isAttachment?.()) {
    throw capabilityError("invalid_ref", "item is not an attachment", {
      kind: "attachment",
      reason: "wrong_kind",
    });
  }
  return attachment;
}

async function canonicalAttachmentVersion(attachment: Zotero.Item) {
  const base = canonicalItemVersion(attachment);
  let path = "";
  try {
    path = trimText(await attachment.getFilePathAsync?.(), FIELD_TEXT_LIMIT);
  } catch {
    path = "";
  }
  return {
    ...base,
    revision: hashSynthesisContractCanonicalJson({
      baseRevision: base.revision,
      linkMode: Number(
        (attachment as Zotero.Item & { attachmentLinkMode?: unknown })
          .attachmentLinkMode,
      ),
      path,
      title: trimText(attachment.getField?.("title"), FIELD_TEXT_LIMIT),
      url: trimText(attachment.getField?.("url"), FIELD_TEXT_LIMIT),
      contentType: trimText(
        (attachment as Zotero.Item & { attachmentContentType?: unknown })
          .attachmentContentType,
        512,
      ),
      charset: trimText(
        (attachment as Zotero.Item & { attachmentCharset?: unknown })
          .attachmentCharset,
        512,
      ),
    }),
  };
}

async function canonicalAttachmentResult(attachment: Zotero.Item) {
  const ref = {
    libraryId: normalizeLibraryId(attachment.libraryID),
    key: trimText(attachment.key),
  };
  const parent = (attachment as Zotero.Item & { parentItem?: Zotero.Item })
    .parentItem;
  let path = "";
  try {
    path = trimText(await attachment.getFilePathAsync?.(), FIELD_TEXT_LIMIT);
  } catch {
    path = "";
  }
  const linkMode = Number(
    (attachment as Zotero.Item & { attachmentLinkMode?: unknown })
      .attachmentLinkMode,
  );
  const semanticLinkMode =
    linkMode === 0
      ? "stored_file"
      : linkMode === 1
        ? "stored_url"
        : linkMode === 2
          ? "linked_file"
          : linkMode === 3
            ? "linked_url"
            : "embedded_image";
  const fileState = attachmentFileStateForPath(semanticLinkMode, path);
  return strictJsonObject({
    ref,
    parentRef: parent
      ? {
          libraryId: normalizeLibraryId(parent.libraryID),
          key: trimText(parent.key),
        }
      : null,
    revision: (await canonicalAttachmentVersion(attachment)).revision,
    title: trimText(attachment.getField?.("title"), FIELD_TEXT_LIMIT),
    filename:
      trimText(
        (attachment as Zotero.Item & { attachmentFilename?: unknown })
          .attachmentFilename,
        FIELD_TEXT_LIMIT,
      ) || null,
    contentType:
      trimText(
        (attachment as Zotero.Item & { attachmentContentType?: unknown })
          .attachmentContentType,
        512,
      ) || null,
    charset:
      trimText(
        (attachment as Zotero.Item & { attachmentCharset?: unknown })
          .attachmentCharset,
        512,
      ) || null,
    url: trimText(attachment.getField?.("url"), FIELD_TEXT_LIMIT) || null,
    linkMode: semanticLinkMode,
    role: semanticLinkMode === "embedded_image" ? "note_image" : "ordinary",
    file:
      fileState === "not_applicable"
        ? { state: "not_applicable" }
        : fileState === "available"
          ? { state: "available", path, sizeBytes: 0, modifiedAt: null }
          : { state: "missing" },
  });
}

function attachmentRefFromItem(attachment: Zotero.Item) {
  return {
    libraryId: normalizeLibraryId(attachment.libraryID),
    key: trimText(attachment.key),
  };
}

async function executeAttachmentMutation(
  request:
    | AttachmentCreateRequestDto
    | AttachmentUpdateMetadataRequestDto
    | AttachmentReplaceFileRequestDto
    | AttachmentMoveRequestDto
    | AttachmentRemoveRequestDto,
  operation:
    | "attachments.create"
    | "attachments.updateMetadata"
    | "attachments.replaceFile"
    | "attachments.move"
    | "attachments.remove",
  scope: ZoteroHostMutationCallerScope,
  primitives: ZoteroHostAttachmentMutationPrimitives,
  control?: WorkflowCallControl,
  semanticInput?: JsonValue,
  beforeEffect?: CanonicalMutationEffectGuard,
): Promise<MutationExecutionResult<JsonObject>> {
  const operationId = trimText(request.operationId, 129);
  if (!operationId || operationId.length > 128) {
    throw capabilityError("invalid_request", "operationId is invalid", {
      reason: "invalid_value",
      field: "operationId",
      operation,
    });
  }
  const normalized = strictJsonObject({ ...request, operationId });
  const isPreparedStoredFile =
    (operation === "attachments.create" &&
      (request as AttachmentCreateRequestDto).source.kind === "stored_file") ||
    operation === "attachments.replaceFile";
  const cleanup = isPreparedStoredFile
    ? primitives.cleanupPreparedFile
    : undefined;
  try {
    return await executeReservedMutation<JsonObject>({
      scope,
      operationId,
      operation,
      semanticInput: semanticInput || normalized,
      control,
      async execute() {
        return withPreparedFileCleanup(cleanup, async () => {
          if (operation === "attachments.create") {
            const input = request as AttachmentCreateRequestDto;
            const parent =
              input.placement.kind === "child"
                ? await (async () => {
                    const placement = input.placement;
                    if (placement.kind !== "child") return null;
                    return withZoteroHostSlice(control, async () => {
                      await beforeEffect?.("read");
                      return requireItem(
                        canonicalItemRef(placement.parentRef),
                        "parent item",
                      );
                    });
                  })()
                : null;
            const libraryId = await withZoteroHostSlice(control, async () => {
              if (!parent) await beforeEffect?.("read");
              return parent
                ? normalizeLibraryId(parent.libraryID)
                : parsePositiveInteger(
                    input.placement.kind === "top_level"
                      ? input.placement.libraryId
                      : undefined,
                  ) || normalizeLibraryId(undefined);
            });
            const collectionRefs =
              input.placement.kind === "top_level"
                ? (input.placement.collectionRefs || []).map(
                    canonicalCollectionRef,
                  )
                : [];
            const collections: Zotero.Collection[] = [];
            for (const ref of collectionRefs) {
              const collection = await withZoteroHostSlice(control, () =>
                resolveCollection(ref),
              );
              if (!collection) throw notFoundError("collection", ref);
              const collectionLibraryId = await withZoteroHostSlice(
                control,
                () => normalizeLibraryId((collection as any).libraryID),
              );
              if (collectionLibraryId !== libraryId) {
                throw capabilityError(
                  "invalid_request",
                  "attachment placement crosses libraries",
                  {
                    reason: "invalid_combination",
                    operation,
                  },
                );
              }
              collections.push(collection);
            }
            let created: Zotero.Item | null = null;
            try {
              if (input.source.kind === "stored_file") {
                if (!primitives.createStoredFile) {
                  throw new Error("stored attachment import is unavailable");
                }
                created = await primitives.createStoredFile(input, parent);
              } else if (input.source.kind === "linked_url") {
                const source = input.source;
                created = await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  const attachment =
                    await brokerMutationPrimitives.attachment.createFromUrl({
                      parent,
                      libraryID: libraryId,
                      url: source.url,
                      title: input.metadata?.title,
                      contentType: input.metadata?.contentType,
                    });
                  if (parent) {
                    beforeEffect?.markWritten([
                      { kind: "item", ref: canonicalItemRef(parent) },
                    ]);
                  }
                  return attachment;
                });
              } else {
                const source = input.source;
                created = await importDownloadedStoredUrlAttachment({
                  url: source.url,
                  fallbackFilename: storedUrlFallbackFilename(
                    input.metadata?.contentType,
                  ),
                  parent,
                  libraryId,
                  metadata: {
                    ...input.metadata,
                    originalUrl: input.metadata?.originalUrl || source.url,
                  },
                  control,
                  beforeEffect,
                  writtenEntities: parent
                    ? [{ kind: "item", ref: canonicalItemRef(parent) }]
                    : [],
                });
              }
              for (const collection of collections) {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  await brokerMutationPrimitives.collection.add(
                    created!,
                    collection,
                  );
                  beforeEffect?.markWritten([
                    {
                      kind: "collection",
                      ref: canonicalCollectionRef(collection),
                    },
                  ]);
                });
              }
            } catch (primary) {
              if (!created) {
                const nativeStatus =
                  nativeMutations.attachmentFailureStatus(primary);
                if (
                  nativeStatus === "unknown" ||
                  nativeStatus === "repair_required"
                ) {
                  throw new MutationAuthorityExecutionError(
                    nativeStatus,
                    "execution_failed",
                    nativeStatus === "repair_required" ? "cleanup" : "commit",
                    nativeStatus === "repair_required"
                      ? "manual_repair"
                      : "reconcile",
                    {
                      phase:
                        nativeStatus === "repair_required"
                          ? "cleanup"
                          : "commit",
                      recovery:
                        nativeStatus === "repair_required"
                          ? "manual_repair"
                          : "reconcile",
                      affectedCount: 1,
                      residualCount: nativeStatus === "repair_required" ? 1 : 0,
                    },
                    primary instanceof Error
                      ? primary.message
                      : "attachment creation outcome is unknown",
                  );
                }
                throw new MutationAuthorityExecutionError(
                  "failed",
                  "execution_failed",
                  "commit",
                  "retry_same_operation",
                  { phase: "commit", recovery: "retry_same_operation" },
                  primary instanceof Error
                    ? primary.message
                    : "attachment creation failed",
                );
              }
              const ref = await withZoteroHostSlice(control, () =>
                attachmentRefFromItem(created!),
              );
              try {
                await withZoteroHostSlice(control, () =>
                  brokerMutationPrimitives.attachment.remove(created!),
                );
              } catch {
                throw new MutationAuthorityExecutionError(
                  "repair_required",
                  "execution_failed",
                  "compensation",
                  "manual_repair",
                  {
                    phase: "cleanup",
                    recovery: "manual_repair",
                    affectedCount: 1,
                    residualCount: 1,
                  },
                  primary instanceof Error
                    ? primary.message
                    : "attachment initialization failed",
                  [{ kind: "item", ref }],
                  [{ kind: "item", ref }],
                );
              }
              throw new MutationAuthorityExecutionError(
                "failed",
                "execution_failed",
                "compensation",
                "retry_same_operation",
                {
                  phase: "cleanup",
                  recovery: "retry_same_operation",
                  affectedCount: 1,
                  residualCount: 0,
                },
                primary instanceof Error
                  ? primary.message
                  : "attachment initialization failed",
                [{ kind: "item", ref }],
              );
            }
            return withZoteroHostSlice(control, async () => {
              const ref = attachmentRefFromItem(created!);
              const confirmed = requireAttachment(ref);
              return {
                outcome: "committed" as const,
                changes: [
                  {
                    entity: { kind: "item" as const, ref },
                    effect: "created" as const,
                    before: null,
                    after: await canonicalAttachmentVersion(confirmed),
                  },
                ],
                result: strictJsonObject({
                  attachment: await canonicalAttachmentResult(confirmed),
                }),
              };
            });
          }

          const input = request as
            | AttachmentUpdateMetadataRequestDto
            | AttachmentReplaceFileRequestDto
            | AttachmentMoveRequestDto
            | AttachmentRemoveRequestDto;
          const attachmentRef = canonicalItemRef(input.attachmentRef);
          const { attachment, before } = await withZoteroHostSlice(
            control,
            async () => {
              await beforeEffect?.("read");
              const attachment = requireAttachment(attachmentRef);
              if ((await canonicalAttachmentRole(attachment)) !== "ordinary") {
                throw new MutationAuthorityExecutionError(
                  "failed",
                  "invalid_ref",
                  "read",
                  "refresh_and_retry_new_operation",
                  { kind: "attachment", reason: "wrong_kind" },
                  `${operation} requires an ordinary attachment`,
                  [{ kind: "item", ref: attachmentRef }],
                );
              }
              return {
                attachment,
                before: await canonicalAttachmentVersion(attachment),
              };
            },
          );

          if (operation === "attachments.updateMetadata") {
            const patch = (input as AttachmentUpdateMetadataRequestDto).patch;
            const fields = Object.fromEntries(
              Object.entries(patch || {}).map(([key, value]) => [
                key === "contentType" ? "contentType" : key,
                value ?? "",
              ]),
            );
            if (!Object.keys(fields).length) {
              throw new MutationAuthorityExecutionError(
                "failed",
                "invalid_request",
                "validation",
                "refresh_and_retry_new_operation",
                { reason: "missing_field", field: "patch", operation },
                "attachment metadata patch is empty",
              );
            }
            const current = await withZoteroHostSlice(control, () =>
              Object.fromEntries(
                Object.keys(fields).map((field) => [
                  field,
                  trimText(attachment.getField?.(field)),
                ]),
              ),
            );
            const changed = Object.entries(fields).some(
              ([field, value]) => current[field] !== String(value),
            );
            if (changed)
              await withZoteroHostSlice(control, async () => {
                await beforeEffect?.("effect");
                return brokerMutationPrimitives.attachment.update(
                  attachment,
                  fields,
                );
              });
            return withZoteroHostSlice(control, async () => {
              const afterAttachment = requireAttachment(attachmentRef);
              const after = await canonicalAttachmentVersion(afterAttachment);
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "item" as const, ref: attachmentRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: strictJsonObject({
                  attachment: await canonicalAttachmentResult(afterAttachment),
                }),
              };
            });
          }

          if (operation === "attachments.replaceFile") {
            if (!primitives.replaceFile) {
              throw new MutationAuthorityExecutionError(
                "failed",
                "unsupported_operation",
                "validation",
                "none",
                { memberOrOperation: operation },
                "attachment replacement is unavailable",
              );
            }
            let replaced: Zotero.Item;
            try {
              replaced = await primitives.replaceFile(
                input as AttachmentReplaceFileRequestDto,
                attachment,
              );
            } catch (error) {
              if (error instanceof MutationAuthorityExecutionError) throw error;
              throw attachmentExecutionFailure(
                nativeMutations.attachmentFailureStatus(error) ?? "unknown",
                attachmentRef,
                error instanceof Error
                  ? error.message
                  : "attachment replacement failed",
              );
            }
            return withZoteroHostSlice(control, async () => {
              const after = await canonicalAttachmentVersion(replaced);
              const changed = before.revision !== after.revision;
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "item" as const, ref: attachmentRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: strictJsonObject({
                  attachment: await canonicalAttachmentResult(replaced),
                  outcome: changed ? "replaced" : "unchanged",
                }),
              };
            });
          }

          if (operation === "attachments.move") {
            const placement = (input as AttachmentMoveRequestDto).placement;
            const {
              oldParent,
              oldCollections,
              nextParent,
              nextCollections,
              changed,
            } = await withZoteroHostSlice(control, () => {
              const oldParent = (attachment as any).parentItem || null;
              const oldCollections = attachment.getCollections().map((id) => {
                const collection = resolveZotero().Collections?.get?.(id);
                if (!collection) {
                  throw new Error(
                    "attachment collection could not be resolved",
                  );
                }
                return collection;
              });
              const nextParent =
                placement.kind === "child"
                  ? requireItem(
                      canonicalItemRef(placement.parentRef),
                      "parent item",
                    )
                  : null;
              const nextCollections =
                placement.kind === "top_level"
                  ? (placement.collectionRefs || []).map((ref) => {
                      const collection = resolveCollection(
                        canonicalCollectionRef(ref),
                      );
                      if (!collection) throw notFoundError("collection", ref);
                      return collection;
                    })
                  : [];
              const changed =
                Number(oldParent?.id || 0) !== Number(nextParent?.id || 0) ||
                JSON.stringify(
                  oldCollections.map((entry) => entry.id).sort(),
                ) !==
                  JSON.stringify(
                    nextCollections.map((entry: any) => entry.id).sort(),
                  );
              return {
                oldParent,
                oldCollections,
                nextParent,
                nextCollections,
                changed,
              };
            });
            if (changed) {
              try {
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  await brokerMutationPrimitives.item.setParent(
                    attachment,
                    nextParent,
                  );
                  beforeEffect?.markWritten([
                    { kind: "item", ref: attachmentRef },
                    ...(nextParent
                      ? [
                          {
                            kind: "item" as const,
                            ref: canonicalItemRef(nextParent),
                          },
                        ]
                      : []),
                  ]);
                });
                await withZoteroHostSlice(control, async () => {
                  await beforeEffect?.("effect");
                  await brokerMutationPrimitives.collection.replace(
                    attachment,
                    nextCollections,
                  );
                  beforeEffect?.markWritten([
                    { kind: "item", ref: attachmentRef },
                    ...nextCollections.map((collection) => ({
                      kind: "collection" as const,
                      ref: canonicalCollectionRef(collection),
                    })),
                  ]);
                });
              } catch (primary) {
                try {
                  await withZoteroHostSlice(control, () =>
                    brokerMutationPrimitives.item.setParent(
                      attachment,
                      oldParent,
                    ),
                  );
                  await withZoteroHostSlice(control, () =>
                    brokerMutationPrimitives.collection.replace(
                      attachment,
                      oldCollections,
                    ),
                  );
                } catch {
                  throw new MutationAuthorityExecutionError(
                    "repair_required",
                    "execution_failed",
                    "compensation",
                    "manual_repair",
                    {
                      phase: "cleanup",
                      recovery: "manual_repair",
                      affectedCount: 1,
                      residualCount: 1,
                    },
                    primary instanceof Error
                      ? primary.message
                      : "attachment move failed",
                    [{ kind: "item", ref: attachmentRef }],
                    [{ kind: "item", ref: attachmentRef }],
                  );
                }
                throw new MutationAuthorityExecutionError(
                  "failed",
                  "execution_failed",
                  "compensation",
                  "retry_same_operation",
                  {
                    phase: "cleanup",
                    recovery: "retry_same_operation",
                    affectedCount: 1,
                    residualCount: 0,
                  },
                  primary instanceof Error
                    ? primary.message
                    : "attachment move failed",
                  [{ kind: "item", ref: attachmentRef }],
                );
              }
            }
            return withZoteroHostSlice(control, async () => {
              const afterAttachment = requireAttachment(attachmentRef);
              const after = await canonicalAttachmentVersion(afterAttachment);
              return {
                outcome: changed
                  ? ("committed" as const)
                  : ("unchanged" as const),
                changes: [
                  {
                    entity: { kind: "item" as const, ref: attachmentRef },
                    effect: changed
                      ? ("updated" as const)
                      : ("unchanged" as const),
                    before,
                    after,
                  },
                ],
                result: strictJsonObject({
                  attachment: await canonicalAttachmentResult(afterAttachment),
                  outcome: changed ? "moved" : "unchanged",
                }),
              };
            });
          }

          await withZoteroHostSlice(control, async () => {
            await beforeEffect?.("effect");
            return brokerMutationPrimitives.attachment.remove(attachment);
          });
          const after = {
            revision: hashSynthesisContractCanonicalJson({
              ref: attachmentRef,
              state: "deleted",
              operationId,
            }),
            state: "deleted" as const,
          };
          return {
            outcome: "committed",
            changes: [
              {
                entity: { kind: "item", ref: attachmentRef },
                effect: "deleted",
                before,
                after,
              },
            ],
            result: strictJsonObject({
              attachmentRef,
              outcome: "permanently_deleted",
            }),
          };
        });
      },
    });
  } catch (error) {
    if (error instanceof MutationAuthorityAdmissionError) {
      throw mutationAdmissionError(error);
    }
    throw error;
  }
}

let mutationPreviewTargetLimit = 10_000;

function buildItemChangeTypePreview(request: {
  itemRef: ZoteroHostItemRefInput;
  targetItemType: string;
  incompatibleData: "reject" | "move_to_extra" | "drop";
}) {
  const itemRef = canonicalItemRef(request.itemRef);
  const item = requireItem(itemRef, "item");
  if (item.isNote?.() || item.isAttachment?.() || item.isAnnotation?.()) {
    throw capabilityError("invalid_ref", "item is not a regular item", {
      kind: "item",
      reason: "wrong_kind",
    });
  }
  const targetItemType = trimText(request.targetItemType, 128);
  try {
    resolveZotero().ItemTypes.getID(targetItemType);
    const target = new (resolveZotero().Item as typeof Zotero.Item)(
      targetItemType as any,
    );
    if (
      target.isNote?.() ||
      target.isAttachment?.() ||
      target.isAnnotation?.()
    ) {
      throw new Error("not a regular item type");
    }
  } catch {
    throw capabilityError("invalid_request", "target item type is invalid", {
      reason: "unsupported_value",
      field: "targetItemType",
      operation: "item.changeType",
    });
  }
  const detail = serializeItemDetail(item);
  const fields = Object.fromEntries(
    Object.entries(detail.fields).map(([field, value]) => [
      field,
      String(value),
    ]),
  );
  const preservedFields: Record<string, string> = {};
  const incompatible: Array<{ kind: "field"; field: string; value: string }> =
    [];
  for (const [field, value] of Object.entries(fields)) {
    if (itemTypeSupportsField(targetItemType, field))
      preservedFields[field] = value;
    else incompatible.push({ kind: "field", field, value });
  }
  const creators = (() => {
    try {
      return (
        (
          item as Zotero.Item & {
            getCreators?: () => ZoteroHostMetadataCreatorDto[];
          }
        ).getCreators?.() || []
      );
    } catch {
      return [];
    }
  })();
  const movedToExtra =
    request.incompatibleData === "move_to_extra"
      ? incompatible.map((source) => ({
          source,
          serializedLine: `${source.field}: ${source.value}`,
        }))
      : [];
  const resultFields = { ...preservedFields };
  if (movedToExtra.length) {
    resultFields.extra = [
      resultFields.extra || "",
      ...movedToExtra.map((entry) => entry.serializedLine),
    ]
      .filter(Boolean)
      .join("\n");
  }
  const version = canonicalItemVersion(item);
  const plan: MutationPlanByOperation["item.changeType"] = {
    itemRef,
    sourceRevision: version.revision,
    sourceItemType: item.itemType,
    targetItemType,
    incompatibleData: request.incompatibleData,
    preservedFields,
    preservedCreators: creators,
    remappedFields: [],
    movedToExtra,
    dropped: request.incompatibleData === "drop" ? incompatible : [],
    resultFields,
    resultCreators: creators,
  };
  return {
    semanticInput: {
      operation: "item.changeType" as const,
      itemRef,
      targetItemType,
      incompatibleData: request.incompatibleData,
    },
    plan,
    observations: [
      { entity: { kind: "item" as const, ref: itemRef }, version },
    ],
    outcome:
      item.itemType === targetItemType
        ? ("unchanged" as const)
        : ("would_change" as const),
  };
}

function canonicalCollectionVersion(collection: Zotero.Collection) {
  const members = (() => {
    let children: Zotero.Item[];
    try {
      children = collection.getChildItems(false, false);
    } catch {
      throw canonicalReadFailure("collection");
    }
    if (!Array.isArray(children)) throw canonicalReadFailure("collection");
    return children
      .map((item) => ({
        libraryId: normalizeLibraryId(item.libraryID),
        key: trimText(item.key),
      }))
      .sort((left, right) => {
        const leftId = `${left.libraryId}:${left.key}`;
        const rightId = `${right.libraryId}:${right.key}`;
        return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
      });
  })();
  return {
    revision: hashSynthesisContractCanonicalJson({
      collection: serializeCollection(collection),
      members,
    }),
    state: "active" as const,
  };
}

type LegacyDestructivePreparedMutation = {
  semanticInput: JsonObject;
  plan: MutationPlanByOperation[
    | "item.changeType"
    | "item.remove"
    | "collection.remove"];
  observations: MutationEntityObservationDto[];
  outcome: "would_change" | "unchanged";
  preparedAt: number;
  scope: string;
  semanticDigest: string;
  planDigest: string;
  observationDigest: string;
};

const PRIVATE_PREPARED_MUTATION_TTL_MS = 15 * 60 * 1000;

function preparedMutationScope(scope: ZoteroHostMutationCallerScope) {
  const ownerId = trimText(scope?.ownerId, 256);
  if (!ownerId) {
    throw capabilityError("invalid_request", "caller scope is invalid", {
      reason: "invalid_value",
      field: "callerScope",
    });
  }
  return ownerId;
}

async function prepareLegacyDestructiveMutation(
  request:
    | MutationPreviewRequestByOperation["item.changeType"]
    | MutationPreviewRequestByOperation["item.remove"]
    | MutationPreviewRequestByOperation["collection.remove"],
  scope: ZoteroHostMutationCallerScope,
): Promise<LegacyDestructivePreparedMutation> {
  let built: {
    semanticInput: JsonObject;
    plan: JsonObject;
    observations: Array<any>;
    outcome: "would_change" | "unchanged";
  };
  if (request.operation === "item.changeType") {
    built = buildItemChangeTypePreview(request);
  } else if (request.operation === "item.remove") {
    if (request.disposition !== "permanent") {
      throw capabilityError(
        "invalid_request",
        "preview requires permanent removal",
        {
          reason: "invalid_value",
          field: "disposition",
          operation: "item.remove",
        },
      );
    }
    const itemRef = canonicalItemRef(request.itemRef);
    const item = requireItem(itemRef, "item");
    const children: Zotero.Item[] = [];
    const seen = new Set([item.id]);
    const visit = (current: Zotero.Item) => {
      const ids = current.isRegularItem()
        ? [...current.getNotes(true), ...current.getAttachments(true)]
        : current.isNote()
          ? current.getAttachments(true)
          : current.isFileAttachment()
            ? current.getAnnotations(true).map((annotation) => annotation.id)
            : [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (seen.size > mutationPreviewTargetLimit) {
          throw capabilityError(
            "resource_limited",
            "removal plan is too large",
            {
              resource: "items",
              limit: mutationPreviewTargetLimit,
              observed: seen.size,
            },
          );
        }
        const child = resolveZotero().Items.get(id);
        if (!child) throw preparedMutationStaleError();
        visit(child);
        children.push(child);
      }
    };
    visit(item);
    const version = canonicalItemVersion(item);
    const childPlans = children.map((child) => ({
      ref: {
        libraryId: normalizeLibraryId(child.libraryID),
        key: trimText(child.key),
      },
      kind: child.isNote?.()
        ? ("note" as const)
        : child.isAttachment?.()
          ? ("attachment" as const)
          : ("annotation" as const),
      revision: canonicalItemVersion(child).revision,
    }));
    built = {
      semanticInput: { ...request, itemRef },
      plan: {
        itemRef,
        revision: version.revision,
        childPolicy: request.childPolicy,
        children: childPlans,
        managedResources: {
          storedFiles: [item, ...children].filter(
            (child) =>
              child.isFileAttachment() && !child.isLinkedFileAttachment(),
          ).length,
          noteImages: 0,
          notePayloads: 0,
          linkedFilesPreserved: 0,
        },
        relationInvalidations: [],
      },
      observations: [
        { entity: { kind: "item", ref: itemRef }, version },
        ...children.map((child, index) => ({
          entity: { kind: "item", ref: childPlans[index].ref },
          version: canonicalItemVersion(child),
        })),
      ],
      outcome: "would_change",
    };
  } else if (request.operation === "collection.remove") {
    const collectionRef = canonicalCollectionRef(request.collectionRef);
    const collection = resolveCollection(collectionRef);
    if (!collection) throw notFoundError("collection", collectionRef);
    const allCollections = (
      resolveZotero().Collections as unknown as {
        getByLibrary?: (libraryId: number) => Zotero.Collection[];
      }
    ).getByLibrary?.(collectionRef.libraryId) || [collection];
    const descendants: Zotero.Collection[] = [];
    const pending = [collection];
    while (pending.length) {
      const current = pending.shift()!;
      descendants.push(current);
      pending.push(
        ...allCollections.filter(
          (candidate) =>
            Number((candidate as any).parentID || 0) ===
            Number((current as any).id),
        ),
      );
      if (descendants.length > mutationPreviewTargetLimit) {
        throw capabilityError(
          "resource_limited",
          "collection plan is too large",
          {
            resource: "items",
            limit: mutationPreviewTargetLimit,
            observed: descendants.length,
          },
        );
      }
    }
    const deletedCollections = descendants.map((entry) => ({
      ref: {
        libraryId: collectionRef.libraryId,
        key: trimText((entry as any).key),
      },
      revision: canonicalCollectionVersion(entry).revision,
    }));
    const detachedMemberships: Array<{
      collectionRef: (typeof deletedCollections)[number]["ref"];
      itemRef: { libraryId: number; key: string };
      itemRevision: string;
    }> = [];
    for (const [index, entry] of descendants.entries()) {
      const collectionId = parsePositiveInteger((entry as any).id);
      if (!collectionId) {
        throw capabilityError(
          "execution_failed",
          "collection descendant identity is invalid",
          { phase: "read", recovery: "refresh_and_retry_new_operation" },
        );
      }
      let cursor: string | undefined;
      do {
        const page: Awaited<ReturnType<typeof queryZoteroLibraryPage>> =
          await queryZoteroLibraryPage(
            {
              libraryId: collectionRef.libraryId,
              collectionId,
              limit: LIBRARY_LIST_LIMIT_MAX,
              ...(cursor ? { cursor } : {}),
            },
            {
              defaultLibraryId: collectionRef.libraryId,
              defaultLimit: LIBRARY_LIST_LIMIT_MAX,
              maxLimit: LIBRARY_LIST_LIMIT_MAX,
            },
          );
        for (const item of page.items) {
          detachedMemberships.push({
            collectionRef: deletedCollections[index].ref,
            itemRef: {
              libraryId: normalizeLibraryId(item.libraryID),
              key: trimText(item.key),
            },
            itemRevision: canonicalItemVersion(item).revision,
          });
          if (detachedMemberships.length > mutationPreviewTargetLimit) {
            throw capabilityError(
              "resource_limited",
              "collection membership detach plan is too large",
              {
                resource: "items",
                limit: mutationPreviewTargetLimit,
                observed: detachedMemberships.length,
              },
            );
          }
        }
        cursor = page.nextCursor || undefined;
      } while (cursor);
    }
    built = {
      semanticInput: { ...request, collectionRef },
      plan: {
        collectionRef,
        childPolicy: request.childPolicy,
        deletedCollections,
        detachedMemberships,
      },
      observations: [
        ...descendants.map((entry, index) => ({
          entity: { kind: "collection", ref: deletedCollections[index].ref },
          version: canonicalCollectionVersion(entry),
        })),
        ...detachedMemberships.map((entry) => ({
          entity: { kind: "item", ref: entry.itemRef },
          version: { revision: entry.itemRevision, state: "active" },
        })),
      ],
      outcome: "would_change",
    };
  } else {
    throw capabilityError(
      "unsupported_operation",
      "unsupported preview operation",
      {
        memberOrOperation: trimText(
          (request as { operation?: unknown }).operation,
        ),
      },
    );
  }
  const prepared = {
    ...built,
    plan: built.plan as LegacyDestructivePreparedMutation["plan"],
    observations: built.observations as MutationEntityObservationDto[],
    preparedAt: Date.now(),
    scope: preparedMutationScope(scope),
    semanticDigest: hashSynthesisContractCanonicalJson(built.semanticInput),
    planDigest: hashSynthesisContractCanonicalJson(built.plan),
    observationDigest: hashSynthesisContractCanonicalJson(built.observations),
  };
  return prepared;
}

function preparedMutationStaleError() {
  return new MutationAuthorityExecutionError(
    "failed",
    "conflict",
    "read",
    "refresh_and_retry_new_operation",
    { reason: "revision_mismatch" },
    "prepared mutation no longer matches current Zotero state",
  );
}

async function revalidateLegacyDestructiveMutation(
  prepared: LegacyDestructivePreparedMutation,
  request:
    | MutationPreviewRequestByOperation["item.changeType"]
    | MutationPreviewRequestByOperation["item.remove"]
    | MutationPreviewRequestByOperation["collection.remove"],
  scope: ZoteroHostMutationCallerScope,
) {
  if (prepared.scope !== preparedMutationScope(scope)) {
    throw preparedMutationStaleError();
  }
  if (Date.now() - prepared.preparedAt > PRIVATE_PREPARED_MUTATION_TTL_MS) {
    throw preparedMutationStaleError();
  }
  const semanticDigest = hashSynthesisContractCanonicalJson(
    prepared.semanticInput,
  );
  if (semanticDigest !== prepared.semanticDigest) {
    throw preparedMutationStaleError();
  }
  const current = await prepareLegacyDestructiveMutation(request, scope);
  if (
    current.semanticDigest !== prepared.semanticDigest ||
    current.planDigest !== prepared.planDigest ||
    current.observationDigest !== prepared.observationDigest
  ) {
    throw preparedMutationStaleError();
  }
}

function publicMutationPreviewPlan(
  operation: "item.changeType" | "item.remove" | "collection.remove",
  plan: LegacyDestructivePreparedMutation["plan"],
): JsonObject {
  switch (operation) {
    case "item.changeType": {
      const value = plan as MutationPlanByOperation["item.changeType"];
      return {
        itemRef: value.itemRef,
        sourceItemType: value.sourceItemType,
        targetItemType: value.targetItemType,
        incompatibleData: value.incompatibleData,
        remappedFields: value.remappedFields,
        movedToExtra: value.movedToExtra.map(({ source, serializedLine }) => ({
          source,
          serializedLine,
        })),
        dropped: value.dropped,
      };
    }
    case "item.remove": {
      const value = plan as MutationPlanByOperation["item.remove"];
      return {
        itemRef: value.itemRef,
        childPolicy: value.childPolicy,
        children: value.children.map(({ ref, kind }) => ({ ref, kind })),
        managedResources: value.managedResources,
        relationInvalidations: value.relationInvalidations,
      };
    }
    case "collection.remove": {
      const value = plan as MutationPlanByOperation["collection.remove"];
      return {
        collectionRef: value.collectionRef,
        childPolicy: value.childPolicy,
        deletedCollections: value.deletedCollections.map(({ ref }) => ({
          ref,
        })),
        detachedMemberships: value.detachedMemberships.map(
          ({ collectionRef, itemRef }) => ({ collectionRef, itemRef }),
        ),
      };
    }
  }
}

function publicCanonicalLiteratureIngestPlan(
  prepared: CanonicalLiteratureIngestPrepared,
): JsonObject {
  const paper = prepared.paper;
  return {
    libraryId: prepared.libraryId,
    collectionRef: prepared.collectionRef,
    target: prepared.existing
      ? { outcome: "existing", itemRef: prepared.existing.ref }
      : { outcome: "created" },
    required: {
      itemType: paper.itemType,
      fields: paper.fields,
      creators: paper.creators.map((creator) => ({
        ...(creator.name ? { name: creator.name } : {}),
        ...(creator.firstName ? { firstName: creator.firstName } : {}),
        ...(creator.lastName ? { lastName: creator.lastName } : {}),
        ...(creator.creatorType ? { creatorType: creator.creatorType } : {}),
      })),
      identifiers: {
        ...(paper.doi ? { doi: paper.doi } : {}),
        ...(paper.arxiv ? { arxiv: paper.arxiv } : {}),
        ...(paper.pmid ? { pmid: paper.pmid } : {}),
        ...(paper.isbn ? { isbn: paper.isbn } : {}),
      },
      collection: prepared.collectionRef,
    },
    enrichment: {
      pdf: paper.pdfUrl ? "requested" : "skipped",
      landing:
        paper.attachLandingUrlOnMissingPdf && paper.landingUrl
          ? "requested_if_pdf_missing"
          : "skipped",
    },
  };
}

async function canonicalMutationPreviewFacts(
  request: MutationPreviewRequestByOperation[MutationPreviewOperation],
): Promise<{ changed: boolean; plan: JsonObject }> {
  if (isManagedSemanticOperation(request.operation)) {
    const managedRequest = request as ManagedSemanticRequest;
    const prepared = normalizeManagedSemanticRequest(managedRequest);
    if (prepared.target?.kind === "update") {
      const target = prepared.target;
      const note = await withZoteroHostSlice({}, () =>
        requireNote(target.noteRef),
      );
      const inspection = await inspectManagedNote(note, {
        runNativeSlice: (run) => withZoteroHostSlice({}, run),
      });
      if (
        inspection.kind !== "managed" ||
        inspection.noteKind !== prepared.kind
      ) {
        throw capabilityError(
          "conflict",
          "managed note kind does not match the writer",
          {
            reason: "ambiguous_state",
            kind: "note",
          },
        );
      }
      return {
        changed: true,
        plan: {
          kind: prepared.kind,
          target: prepared.target,
          payloadBytes: new TextEncoder().encode(
            JSON.stringify(prepared.publicPayload),
          ).byteLength,
        },
      };
    }
    const parentRef = prepared.parentRef || prepared.target?.parentRef;
    if (!parentRef)
      throw capabilityError("invalid_request", "managed target is missing", {
        reason: "missing_field",
      });
    const singleton = await managedSingleton(parentRef, prepared.kind);
    return {
      changed: true,
      plan: {
        kind: prepared.kind,
        parentRef,
        outcome: singleton.note ? "replaced" : "created",
        payloadBytes: new TextEncoder().encode(
          JSON.stringify(prepared.publicPayload),
        ).byteLength,
      },
    };
  }
  if (request.operation === "attachments.replaceFile") {
    const attachment = await withZoteroHostSlice({}, () =>
      requireAttachment(request.attachmentRef),
    );
    const unchanged =
      await nativeMutations.attachments.matchesStoredContentManifest({
        attachment,
        content: request.source.content,
        admit: (work) => withZoteroHostSlice({}, work),
      });
    return {
      changed: !unchanged,
      plan: {
        attachmentRef: request.attachmentRef,
        filename:
          request.source.targetFilename ||
          request.source.content.main.relativePath,
        sizeBytes: request.source.content.main.sizeBytes,
        companionCount: request.source.content.companions.length,
      },
    };
  }
  if (request.operation === "notes.upsertPayload") {
    const note = await withZoteroHostSlice({}, () =>
      requireNote(request.noteRef),
    );
    const { operation: _operation, ...payloadRequest } = request;
    const payload = normalizeLogicalNotePayloadRequest(payloadRequest);
    const matches = (await listMutationPayloadBlocks(note)).filter(
      (block) => block.payloadType === payload.payloadType,
    );
    const unchanged =
      matches.length === 1 &&
      logicalPayloadHashFromBlock(matches[0]) ===
        canonicalLogicalNotePayloadHash(payload);
    return {
      changed: !unchanged,
      plan: {
        noteRef: request.noteRef,
        payloadType: payload.payloadType,
        noteKind: payload.noteKind,
        format: payload.format,
        schemaVersion: payload.schemaVersion,
        outcome: unchanged
          ? "unchanged"
          : matches.length
            ? "replaced"
            : "created",
      },
    };
  }
  return withZoteroHostSlice({}, (): { changed: boolean; plan: JsonObject } => {
    switch (request.operation) {
      case "item.create":
        return {
          changed: true,
          plan: strictJsonObject({
            itemType: request.itemType,
            fields: request.fields || {},
            creators: request.creators || [],
            collectionRefs: request.collectionRefs || [],
            relatedRefs: request.initialRelatedRefs || [],
            tags: request.initialTags || [],
          }),
        };
      case "item.updateMetadata": {
        const item = requireItem(request.itemRef);
        const fields = request.patch.fields
          ? applicableMetadataFieldPatch(item, request.patch.fields)
          : {};
        const changed =
          Object.entries(fields).some(
            ([field, value]) =>
              readField(item, field, FIELD_TEXT_LIMIT) !== String(value ?? ""),
          ) ||
          (request.patch.creators !== undefined &&
            JSON.stringify(item.getCreators()) !==
              JSON.stringify(request.patch.creators));
        return {
          changed,
          plan: strictJsonObject({
            itemRef: request.itemRef,
            fields,
            ...(request.patch.creators
              ? { creators: request.patch.creators }
              : {}),
          }),
        };
      }
      case "item.updateTags":
      case "statusTags.transition": {
        const item = requireItem(request.itemRef);
        const current = failClosedMutationTags(item, request.itemRef);
        const add =
          request.operation === "statusTags.transition"
            ? normalizeStatusTransitionKeys(request.add, "add").map(
                getBuiltinStatusTag,
              )
            : request.add.map((tag) => trimText(tag, TAG_TEXT_LIMIT));
        const remove =
          request.operation === "statusTags.transition"
            ? normalizeStatusTransitionKeys(request.remove, "remove").map(
                getBuiltinStatusTag,
              )
            : request.remove.map((tag) => trimText(tag, TAG_TEXT_LIMIT));
        const added = [...new Set(add)].filter((tag) => !current.includes(tag));
        const removed = [...new Set(remove)].filter((tag) =>
          current.includes(tag),
        );
        return {
          changed: !!(added.length || removed.length),
          plan: { itemRef: request.itemRef, added, removed },
        };
      }
      case "collection.create":
        return {
          changed: true,
          plan: strictJsonObject({
            name: request.name,
            placement: request.placement,
            memberRefs: request.initialMemberRefs || [],
          }),
        };
      case "collection.update": {
        const collection = resolveCollection(request.collectionRef)!;
        const parent = request.patch.parentRef
          ? resolveCollection(request.patch.parentRef)
          : null;
        const changed =
          (request.patch.name !== undefined &&
            collection.name !== request.patch.name.trim()) ||
          (request.patch.parentRef !== undefined &&
            Number(collection.parentID || 0) !== Number(parent?.id || 0));
        return {
          changed,
          plan: strictJsonObject({
            collectionRef: request.collectionRef,
            patch: request.patch,
          }),
        };
      }
      case "collection.updateMembership": {
        const collection = resolveCollection(request.collectionRef)!;
        const { addRefs, removeRefs } = normalizeCollectionMembershipRefs(
          request.operation,
          request.add,
          request.remove,
        );
        const added = addRefs.filter(
          (ref) => !requireItem(ref).getCollections().includes(collection.id),
        );
        const removed = removeRefs.filter((ref) =>
          requireItem(ref).getCollections().includes(collection.id),
        );
        return {
          changed: !!(added.length || removed.length),
          plan: { collectionRef: request.collectionRef, added, removed },
        };
      }
      case "notes.create":
        return {
          changed: true,
          plan: strictJsonObject({
            placement: request.placement,
            format: request.content.format,
            contentBytes: new TextEncoder().encode(request.content.value)
              .byteLength,
            imageCount: request.content.embeddedImages?.length || 0,
            tags: request.initialTags || [],
          }),
        };
      case "notes.updateContent": {
        const note = requireNote(request.noteRef);
        const content = normalizeNoteContentInput(request.content);
        return {
          changed:
            content.bindings.size > 0 || note.getNote() !== content.value,
          plan: {
            noteRef: request.noteRef,
            format: content.format,
            contentBytes: new TextEncoder().encode(content.value).byteLength,
            imageCount: content.bindings.size,
          },
        };
      }
      case "notes.remove":
        return {
          changed: true,
          plan: { noteRef: request.noteRef, disposition: request.disposition },
        };
      case "attachments.create": {
        const source =
          request.source.kind === "stored_file"
            ? {
                kind: request.source.kind,
                filename:
                  request.source.targetFilename ||
                  request.source.content.main.relativePath,
                sizeBytes: request.source.content.main.sizeBytes,
                companionCount: request.source.content.companions.length,
              }
            : request.source;
        return {
          changed: true,
          plan: strictJsonObject({
            placement: request.placement,
            source,
            metadata: request.metadata || {},
          }),
        };
      }
      case "attachments.updateMetadata": {
        const attachment = requireAttachment(request.attachmentRef);
        const changed = Object.entries(request.patch).some(([field, value]) => {
          const current =
            field === "contentType"
              ? attachment.attachmentContentType
              : field === "charset"
                ? attachment.attachmentCharset
                : attachment.getField(field);
          return String(current || "") !== String(value ?? "");
        });
        return {
          changed,
          plan: strictJsonObject({
            attachmentRef: request.attachmentRef,
            patch: request.patch,
          }),
        };
      }
      case "attachments.move": {
        const attachment = requireAttachment(request.attachmentRef);
        const parent =
          request.placement.kind === "child"
            ? requireItem(request.placement.parentRef)
            : null;
        const collections =
          request.placement.kind === "top_level"
            ? (request.placement.collectionRefs || [])
                .map((ref) => resolveCollection(ref)!.id)
                .sort()
            : [];
        const changed =
          Number(attachment.parentID || 0) !== Number(parent?.id || 0) ||
          JSON.stringify(attachment.getCollections().sort()) !==
            JSON.stringify(collections);
        return {
          changed,
          plan: strictJsonObject({
            attachmentRef: request.attachmentRef,
            placement: request.placement,
          }),
        };
      }
      case "attachments.remove":
        return {
          changed: true,
          plan: {
            attachmentRef: request.attachmentRef,
            disposition: request.disposition,
          },
        };
      default:
        throw capabilityError(
          "unsupported_operation",
          "mutation preview has no domain plan",
          { memberOrOperation: request.operation },
        );
    }
  });
}

async function previewCanonicalMutation(
  request: MutationPreviewRequestByOperation[MutationPreviewOperation],
  scope: ZoteroHostMutationCallerScope,
): Promise<MutationPreviewResult<JsonObject>> {
  assertCanonicalMutationPreviewInput(request);
  if (
    request.operation === "item.addRelated" ||
    request.operation === "item.removeRelated"
  ) {
    const input = normalizeCanonicalRelatedMutationInput(request);
    const prepared = await withZoteroHostSlice({}, () =>
      prepareCanonicalRelatedMutation(input),
    );
    const shouldBePresent = input.operation === "item.addRelated";
    const relations = input.relatedRefs.map((relatedRef) => {
      const present = prepared.current.includes(relatedRef.key);
      const changed = present !== shouldBePresent;
      return {
        relatedRef,
        outcome: shouldBePresent
          ? changed
            ? "added"
            : "already_present"
          : changed
            ? "removed"
            : "already_absent",
      };
    });
    const plan = {
      sourceRef: input.sourceRef,
      relatedRefs: input.relatedRefs,
      relations,
    };
    return {
      schema: "zotero-agents.mutation-preview.v1",
      operation: input.operation,
      outcome: relations.some(
        (relation) =>
          relation.outcome === "added" || relation.outcome === "removed",
      )
        ? "would_change"
        : "unchanged",
      observedAt: new Date().toISOString(),
      domainPlanDigest: hashSynthesisContractCanonicalJson({
        operation: input.operation,
        input,
        plan,
      }),
      plan,
    };
  }
  if (request.operation === "trash.setItemsState") {
    const prepared = await withZoteroHostSlice({}, () =>
      prepareCanonicalTrashMutation(
        request as MutationPreviewRequestByOperation["trash.setItemsState"] &
          Pick<TrashSetItemsStateRequest, "operationId">,
      ),
    );
    return {
      schema: "zotero-agents.mutation-preview.v1",
      operation: request.operation,
      outcome: prepared.targets.length ? "would_change" : "unchanged",
      observedAt: new Date().toISOString(),
      domainPlanDigest: hashSynthesisContractCanonicalJson({
        operation: request.operation,
        input: { itemRefs: request.itemRefs, state: request.state },
        result: prepared.result,
      }),
      plan: prepared.result,
    };
  }
  const destructive =
    request.operation === "item.changeType" ||
    request.operation === "item.remove" ||
    request.operation === "collection.remove";
  if (destructive) {
    const prepared = await withZoteroHostSlice({}, () =>
      prepareLegacyDestructiveMutation(request, scope),
    );
    const plan = publicMutationPreviewPlan(request.operation, prepared.plan);
    return {
      schema: "zotero-agents.mutation-preview.v1",
      operation: request.operation,
      outcome: prepared.outcome,
      observedAt: new Date().toISOString(),
      domainPlanDigest: hashSynthesisContractCanonicalJson({
        operation: request.operation,
        semanticInput: prepared.semanticInput,
        plan: prepared.plan,
      }),
      plan,
    };
  }
  if (request.operation === "literature.ingest") {
    const prepared = await prepareCanonicalLiteratureIngest(request);
    const plan = publicCanonicalLiteratureIngestPlan(prepared);
    const changes = await withZoteroHostSlice({}, () => {
      const item = prepared.existing
        ? requireItem(prepared.existing.ref)
        : null;
      const collection = prepared.collectionRef
        ? resolveCollection(prepared.collectionRef)!
        : null;
      const membership = Boolean(
        collection && (!item || !item.getCollections().includes(collection.id)),
      );
      const hasPdf = item ? itemHasPdfAttachment(item) : false;
      const enrichment =
        !hasPdf &&
        Boolean(
          prepared.paper.pdfUrl ||
          (prepared.paper.attachLandingUrlOnMissingPdf &&
            prepared.paper.landingUrl),
        );
      return { membership, enrichment };
    });
    plan.collectionOutcome = !prepared.collectionRef
      ? "not_requested"
      : changes.membership
        ? "added"
        : "already_present";
    return {
      schema: "zotero-agents.mutation-preview.v1",
      operation: request.operation,
      outcome:
        !prepared.existing || changes.membership || changes.enrichment
          ? "would_change"
          : "unchanged",
      observedAt: new Date().toISOString(),
      domainPlanDigest: hashSynthesisContractCanonicalJson({
        operation: request.operation,
        input: request,
        observations: prepared.observations,
        plan,
      }),
      plan,
    };
  }

  await preflightCanonicalMutationForPublicSurface(request, scope);
  const observations = await withZoteroHostSlice({}, () =>
    collectCanonicalMutationObservations(request),
  );
  const domain = await canonicalMutationPreviewFacts(request);
  const plan: JsonObject = {
    operation: request.operation,
    targets: observations.map(({ entity, version }) => ({
      entity,
      ...("state" in version ? { state: version.state } : {}),
    })),
    ...domain.plan,
  };
  return {
    schema: "zotero-agents.mutation-preview.v1",
    operation: request.operation,
    outcome: domain.changed ? "would_change" : "unchanged",
    observedAt: new Date().toISOString(),
    domainPlanDigest: hashSynthesisContractCanonicalJson({
      operation: request.operation,
      semanticInput: request,
      observations,
      plan,
    }),
    plan,
  };
}

async function selectLibraryItemPage(args: ZoteroHostLibraryListArgs = {}) {
  const limit = Math.min(
    LIBRARY_LIST_LIMIT_MAX,
    Math.max(1, parsePositiveInteger(args.limit) || LIBRARY_LIST_LIMIT_DEFAULT),
  );
  const requestedLibraryId = parsePositiveInteger(args.libraryId);
  const collection = requireCollectionForList(args);
  const collectionId = collection
    ? parsePositiveInteger((collection as unknown as { id?: unknown }).id)
    : 0;
  const collectionLibraryId = collection
    ? parsePositiveInteger(
        (collection as unknown as { libraryID?: unknown }).libraryID,
      )
    : 0;
  const scanLibraryId =
    requestedLibraryId || collectionLibraryId || normalizeLibraryId(undefined);
  const selection = await queryZoteroLibraryPage(
    {
      libraryId: scanLibraryId,
      collectionId,
      tag: args.tag,
      itemType: args.itemType,
      filter: args.filter,
      limit,
      cursor: args.cursor,
    },
    {
      defaultLibraryId: scanLibraryId,
      defaultLimit: LIBRARY_LIST_LIMIT_DEFAULT,
      maxLimit: LIBRARY_LIST_LIMIT_MAX,
    },
  );
  return {
    page: selection.items,
    nextCursor: selection.nextCursor,
    totalScanned: selection.totalScanned,
    returned: selection.returned,
    hasMore: selection.hasMore,
    criteriaHash: selection.criteriaHash,
    afterItemId: selection.afterItemId,
    filters: {
      libraryId: requestedLibraryId || undefined,
      collection: collection ? serializeCollection(collection) : undefined,
      tag: selection.criteria.tag || undefined,
      itemType: selection.criteria.itemType || undefined,
      filter: selection.criteria.filter || undefined,
    },
  };
}

async function listLibraryItems(
  input: LibraryListItemsRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListItemsPageDto> {
  throwIfWorkflowCallCanceled(control);
  const collection = await withZoteroHostSlice(control, () =>
    input.collectionRef ? resolveCollection(input.collectionRef) : null,
  );
  if (input.collectionRef && !collection) {
    throw notFoundError("collection", input.collectionRef);
  }
  const libraryId = normalizeLibraryId(
    input.libraryId ?? input.collectionRef?.libraryId,
  );
  if (input.collectionRef && input.collectionRef.libraryId !== libraryId) {
    throw invalidRefError(
      "collection",
      "foreign_scope",
      "collection is outside the requested library",
    );
  }
  try {
    const page = await withZoteroHostSlice(control, () =>
      queryZoteroLibraryPage(
        {
          libraryId,
          collectionId: collection
            ? parsePositiveInteger((collection as any).id)
            : undefined,
          tag: input.tag,
          itemType: input.itemType,
          filter: input.filter,
          limit: input.limit,
          cursor: input.cursor,
        },
        {
          defaultLibraryId: libraryId,
          defaultLimit: LIBRARY_LIST_LIMIT_DEFAULT,
          maxLimit: LIBRARY_LIST_LIMIT_MAX,
        },
      ),
    );
    const items = await mapZoteroHostTargets(
      page.items,
      control,
      serializeCanonicalItemSummary,
    );
    throwIfWorkflowCallCanceled(control);
    return {
      items,
      limit: page.limit,
      nextCursor: page.nextCursor || null,
      hasMore: page.hasMore,
      returned: items.length,
      totalScanned: page.totalScanned,
      criteria: {
        libraryId: page.criteria.libraryId,
        collectionRef: input.collectionRef || null,
        tag: page.criteria.tag || null,
        itemType: page.criteria.itemType || null,
        filter: page.criteria.filter || null,
        order: "stable_identity",
      },
    };
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCriteriaError) {
      throw capabilityError("invalid_request", error.message, {
        reason:
          error.reason === "invalid_type" ? "invalid_type" : "invalid_value",
        field: error.field,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("item");
  }
}

function canonicalCollectionDto(
  collection: Zotero.Collection,
  path: string[],
): CollectionDto {
  const ref = canonicalCollectionRef(collection);
  const parentId = parsePositiveInteger(
    (collection as any).parentID ?? (collection as any).parentCollectionID,
  );
  const parent = parentId ? resolveZotero().Collections?.get?.(parentId) : null;
  if (parentId && !parent) throw canonicalReadFailure("collection");
  const revision =
    (collection as any).version ??
    (collection as any).dateModified ??
    `local:${JSON.stringify([
      String((collection as any).name || ""),
      parent ? canonicalCollectionRef(parent) : null,
    ])}`;
  return {
    ref,
    name: String((collection as any).name || "").trim(),
    parentRef: parent ? canonicalCollectionRef(parent) : null,
    revision: String(revision),
    state: "active",
    path,
  };
}

function canonicalCollectionPath(collection: Zotero.Collection) {
  const names: string[] = [];
  const seen = new Set<number>();
  let current: Zotero.Collection | null = collection;
  for (let depth = 0; current && depth < 1_000; depth += 1) {
    const id = parsePositiveInteger((current as any).id);
    if (id && seen.has(id)) break;
    if (id) seen.add(id);
    const name = trimText((current as any).name);
    if (name) names.unshift(name);
    const parentId = parsePositiveInteger(
      (current as any).parentID ?? (current as any).parentCollectionID,
    );
    current = parentId
      ? resolveZotero().Collections?.get?.(parentId) || null
      : null;
  }
  return names;
}

async function listLibraryCollections(
  input: LibraryListCollectionsRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListCollectionsPageDto> {
  throwIfWorkflowCallCanceled(control);
  if (
    input.libraryId !== undefined &&
    (!Number.isSafeInteger(input.libraryId) || input.libraryId <= 0)
  ) {
    throw capabilityError("invalid_request", "library id is invalid", {
      reason: "invalid_value",
      field: "libraryId",
    });
  }
  const libraryId = normalizeLibraryId(input.libraryId);
  let page;
  try {
    page = await withZoteroHostSlice(control, () =>
      queryZoteroCollectionPage({
        libraryId,
        limit: input.limit,
        cursor: input.cursor,
      }),
    );
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroLibrarySourceQueryError) {
      throw canonicalReadFailure("collection");
    }
    throw error;
  }
  const collections = await mapZoteroHostTargets(page.rows, control, (row) => {
    const id = parsePositiveInteger(
      (row as any).collectionID ?? (row as any).collectionId,
    );
    const raw = id ? resolveZotero().Collections?.get?.(id) : null;
    if (!raw || normalizeLibraryId((raw as any).libraryID) !== libraryId) {
      throw canonicalReadFailure("collection");
    }
    return canonicalCollectionDto(raw, canonicalCollectionPath(raw));
  });
  throwIfWorkflowCallCanceled(control);
  return {
    collections,
    libraryId,
    limit: page.limit,
    total: page.total,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
    returned: collections.length,
    order: "stable_identity",
  };
}

async function listLibrarySavedSearches(
  input: LibraryListSavedSearchesRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListSavedSearchesPageDto> {
  throwIfWorkflowCallCanceled(control);
  const libraryId = normalizeLibraryId(input.libraryId);
  let page;
  try {
    page = await withZoteroHostSlice(control, () =>
      queryZoteroSavedSearchPage({
        libraryId,
        limit: input.limit,
        cursor: input.cursor,
      }),
    );
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroLibrarySourceQueryError) {
      throw canonicalReadFailure("item");
    }
    throw error;
  }
  const savedSearches = page.rows.map((row) => {
    const key = trimText((row as any).key, 64);
    const rowLibraryId = normalizeLibraryId(
      (row as any).libraryID ?? (row as any).libraryId,
    );
    const name = trimText((row as any).savedSearchName ?? (row as any).name);
    if (!key || rowLibraryId !== libraryId) {
      throw canonicalReadFailure("item");
    }
    return {
      ref: { libraryId, key },
      name,
    };
  });
  throwIfWorkflowCallCanceled(control);
  return {
    savedSearches,
    libraryId,
    limit: page.limit,
    total: page.total,
    returned: savedSearches.length,
    hasMore: page.hasMore,
    nextCursor: page.nextCursor,
    order: "stable_identity",
  };
}

const traversalEvidenceRegistry = new Map<
  string,
  LibraryTraversalCompletionEvidenceDto & {
    libraryId: number;
    scope: LibraryTraversalRequestDto["scope"];
    filtered: boolean;
    resumed: boolean;
    visitedItems: number;
    visitedBatches: number;
  }
>();
let traversalEvidenceSequence = 0;

export function verifyLibraryTraversalCompletionEvidence(
  evidence: LibraryTraversalCompletionEvidenceDto,
) {
  const registered = traversalEvidenceRegistry.get(evidence.evidenceId);
  return Boolean(
    registered &&
    registered.criteriaDigest === evidence.criteriaDigest &&
    registered.coverageDigest === evidence.coverageDigest &&
    registered.completedAt === evidence.completedAt,
  );
}

export function consumeTagAuditTraversalCompletionEvidence(args: {
  evidence: LibraryTraversalCompletionEvidenceDto;
  libraryId: number;
  visitedItems: number;
  visitedBatches: number;
}) {
  const registered = traversalEvidenceRegistry.get(args.evidence.evidenceId);
  if (!registered) return false;
  traversalEvidenceRegistry.delete(args.evidence.evidenceId);
  return Boolean(
    registered.libraryId === args.libraryId &&
    registered.scope === "top-level-regular" &&
    !registered.filtered &&
    !registered.resumed &&
    registered.visitedItems === args.visitedItems &&
    registered.visitedBatches === args.visitedBatches &&
    registered.criteriaDigest === args.evidence.criteriaDigest &&
    registered.coverageDigest === args.evidence.coverageDigest &&
    registered.completedAt === args.evidence.completedAt,
  );
}

function traversalLimit(
  value: number | undefined,
  fallback: number,
  hardMax: number,
  resource: "items" | "pages" | "duration_ms",
  field: "pageSize" | "maxItems" | "maxPages" | "maxDurationMs",
) {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw capabilityError("invalid_request", "traversal budget is invalid", {
      reason: "invalid_value",
      field,
    });
  }
  if (resolved > hardMax) {
    throw capabilityError("resource_limited", "traversal budget is invalid", {
      resource,
      limit: hardMax,
      observed: Number.isFinite(resolved) ? Number(resolved) : undefined,
    });
  }
  return resolved;
}

async function issueTraversalEvidence(
  criteriaDigest: string,
  coverageDigest: string,
  facts: Omit<
    NonNullable<ReturnType<typeof traversalEvidenceRegistry.get>>,
    keyof LibraryTraversalCompletionEvidenceDto
  >,
) {
  const completedAt = new Date().toISOString();
  traversalEvidenceSequence += 1;
  const evidenceId = await sha256Hex(
    new TextEncoder().encode(
      JSON.stringify({
        criteriaDigest,
        coverageDigest,
        completedAt,
        sequence: traversalEvidenceSequence,
      }),
    ),
  );
  if (!evidenceId) {
    throw capabilityError(
      "unavailable",
      "traversal evidence hashing is unavailable",
      {
        reason: "runtime",
        kind: "library",
      },
    );
  }
  const evidence = {
    evidenceId,
    criteriaDigest,
    coverageDigest,
    completedAt,
  } satisfies LibraryTraversalCompletionEvidenceDto;
  traversalEvidenceRegistry.set(evidenceId, { ...evidence, ...facts });
  while (traversalEvidenceRegistry.size > 256) {
    const oldest = traversalEvidenceRegistry.keys().next().value;
    if (!oldest) break;
    traversalEvidenceRegistry.delete(oldest);
  }
  return evidence;
}

async function traverseLibraryItems(
  input: LibraryTraversalRequestDto,
  control: WorkflowCallControl,
  onBatch: (batch: LibraryTraversalBatchDto) => Promise<void> | void,
): Promise<LibraryTraversalResultDto> {
  if (input?.scope !== "top-level-regular") {
    throw capabilityError("invalid_request", "traversal scope is unsupported", {
      reason: "unsupported_value",
      field: "scope",
    });
  }
  if (typeof onBatch !== "function") {
    throw capabilityError("invalid_request", "traversal callback is required", {
      reason: "invalid_type",
      field: "onBatch",
    });
  }
  const pageSize = traversalLimit(
    input.pageSize,
    100,
    500,
    "items",
    "pageSize",
  );
  const maxItems = traversalLimit(
    input.maxItems,
    100_000,
    1_000_000,
    "items",
    "maxItems",
  );
  const maxPages = traversalLimit(
    input.maxPages,
    1_000,
    10_000,
    "pages",
    "maxPages",
  );
  const maxDurationMs = traversalLimit(
    input.maxDurationMs,
    300_000,
    1_800_000,
    "duration_ms",
    "maxDurationMs",
  );
  const libraryId = normalizeLibraryId(input.libraryId);
  const startedAt = Date.now();
  const coverage = await createSha256Accumulator();
  if (!coverage) {
    throw capabilityError("unavailable", "traversal hashing is unavailable", {
      reason: "runtime",
      kind: "library",
    });
  }
  const coverageTuples: Array<{
    ref: { libraryId: number; key: string };
    revision: string;
    tagDigest: string;
  }> = [];
  let cursor = input.resumeCursor;
  let visitedItems = 0;
  let visitedBatches = 0;
  let criteriaDigest = "";
  for (;;) {
    if (control?.signal?.aborted) {
      return { outcome: "canceled", libraryId, visitedItems, visitedBatches };
    }
    const remainingItems = maxItems - visitedItems;
    const page = await listLibraryItems(
      {
        libraryId,
        collectionRef: input.collectionRef,
        tag: input.tag,
        itemType: input.itemType,
        filter: input.filter,
        limit: Math.min(pageSize, remainingItems),
        cursor,
      },
      control,
    );
    if (!criteriaDigest) {
      criteriaDigest =
        (await sha256Hex(
          new TextEncoder().encode(
            JSON.stringify({ ...page.criteria, scope: input.scope }),
          ),
        )) || "";
      if (!criteriaDigest) {
        throw capabilityError(
          "unavailable",
          "traversal hashing is unavailable",
          {
            reason: "runtime",
            kind: "library",
          },
        );
      }
    }
    const auditItems = await mapZoteroHostTargets(
      page.items,
      control,
      (item) => {
        const current = requireItem(item.ref);
        if (canonicalItemKind(current) !== "regular")
          throw canonicalReadFailure("item");
        return {
          ...canonicalRegularSummary(current),
          revision: canonicalItemVersion(current).revision,
        };
      },
    );
    const items = await Promise.all(
      auditItems.map(async (item) => {
        if (item.kind !== "regular") {
          throw canonicalReadFailure("item");
        }
        const tags = Array.from(new Set(item.tags)).sort(
          compareCanonicalTextCodeUnits,
        );
        const tagDigest = await sha256Hex(
          new TextEncoder().encode(JSON.stringify(tags)),
        );
        if (!tagDigest) throw canonicalReadFailure("item");
        return { ...item, tags, tagDigest };
      }),
    );
    if (items.length) {
      const batch = { batchIndex: visitedBatches, items };
      await onBatch(batch);
      for (const item of items) {
        coverageTuples.push({
          ref: item.ref,
          revision: item.revision,
          tagDigest: item.tagDigest,
        });
      }
      visitedItems += items.length;
      visitedBatches += 1;
    }
    if (control?.signal?.aborted) {
      return { outcome: "canceled", libraryId, visitedItems, visitedBatches };
    }
    if (!page.hasMore) {
      coverageTuples.sort(
        (left, right) =>
          left.ref.libraryId - right.ref.libraryId ||
          (left.ref.key < right.ref.key
            ? -1
            : left.ref.key > right.ref.key
              ? 1
              : 0),
      );
      for (const tuple of coverageTuples) {
        coverage.update(
          new TextEncoder().encode(
            `${JSON.stringify([tuple.ref, tuple.revision, tuple.tagDigest])}\n`,
          ),
        );
      }
      const completionEvidence = await issueTraversalEvidence(
        criteriaDigest,
        coverage.digestHex(),
        {
          libraryId,
          scope: input.scope,
          filtered: Boolean(
            page.criteria.collectionRef ||
            page.criteria.tag ||
            page.criteria.itemType ||
            page.criteria.filter,
          ),
          resumed: Boolean(input.resumeCursor),
          visitedItems,
          visitedBatches,
        },
      );
      return {
        outcome: "completed",
        libraryId,
        scope: "top-level-regular",
        visitedItems,
        visitedBatches,
        completionEvidence,
      };
    }
    if (!page.nextCursor) throw canonicalReadFailure("item");
    const resumeCursor = page.nextCursor;
    if (visitedItems >= maxItems) {
      return {
        outcome: "resource_limited",
        libraryId,
        visitedItems,
        visitedBatches,
        reason: "max_items",
        resumeCursor,
      };
    }
    if (visitedBatches >= maxPages) {
      return {
        outcome: "resource_limited",
        libraryId,
        visitedItems,
        visitedBatches,
        reason: "max_pages",
        resumeCursor,
      };
    }
    if (Date.now() - startedAt >= maxDurationMs) {
      return {
        outcome: "resource_limited",
        libraryId,
        visitedItems,
        visitedBatches,
        reason: "max_duration",
        resumeCursor,
      };
    }
    cursor = resumeCursor;
  }
}

function snapshotOwnerId(scope?: ZoteroHostLibrarySnapshotCallerScope) {
  const ownerId = trimText(scope?.ownerId, 128);
  return ownerId || "broker-process";
}

function snapshotLibraryId(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw capabilityError(
      "invalid_request",
      "snapshot libraryId must be a positive integer",
      { reason: "invalid_value", field: "libraryId" },
    );
  }
  return value;
}

function snapshotBatchSize(value: unknown, fallback?: number) {
  if (value === undefined) {
    return fallback || ZOTERO_LIBRARY_SNAPSHOT_BATCH_SIZE_DEFAULT;
  }
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw capabilityError(
      "invalid_request",
      "snapshot batchSize must be a positive integer",
      { reason: "invalid_value", field: "batchSize" },
    );
  }
  if (value > ZOTERO_LIBRARY_SNAPSHOT_BATCH_SIZE_MAX) {
    throw capabilityError(
      "resource_limited",
      "snapshot batchSize exceeds the fixed maximum",
      {
        resource: "items",
        limit: ZOTERO_LIBRARY_SNAPSHOT_BATCH_SIZE_MAX,
        observed: value,
      },
    );
  }
  return value;
}

function purgeExpiredSnapshotSessions(now: number) {
  for (const [snapshotId, session] of snapshotSessions) {
    if (session.processId !== snapshotProcessId || now > session.expiresAt) {
      snapshotSessions.delete(snapshotId);
    }
  }
}

function uniqueSnapshotToken(prefix: "snapshot" | "cursor") {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const token = `${prefix}-${snapshotRuntime.randomId()}`;
    if (prefix === "cursor") return token;
    if (!snapshotSessions.has(token)) return token;
  }
  throw capabilityError(
    "unavailable",
    "snapshot identity generation is unavailable",
    { reason: "runtime", kind: "library" },
  );
}

async function captureSnapshotItems(
  libraryId: number,
  control: WorkflowCallControl = {},
) {
  let cursor: string | undefined;
  const captured: ZoteroHostSnapshotCapturedItem[] = [];
  let expectedTotal: number | null = null;
  for (;;) {
    const sourcePage = await withZoteroHostSlice(control, () =>
      queryZoteroLibraryPage(
        {
          libraryId,
          limit: SNAPSHOT_CAPTURE_PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        },
        {
          defaultLibraryId: libraryId,
          defaultLimit: SNAPSHOT_CAPTURE_PAGE_SIZE,
          maxLimit: SNAPSHOT_CAPTURE_PAGE_SIZE,
        },
      ),
    );
    const snapshots = await mapZoteroHostTargets(
      sourcePage.items,
      control,
      serializeLibrarySyncSnapshotItem,
    );
    if (expectedTotal === null) {
      expectedTotal = sourcePage.totalScanned;
      if (expectedTotal > snapshotRuntime.maxItems) {
        throw capabilityError(
          "resource_limited",
          "snapshot item count exceeds the fixed maximum",
          {
            resource: "items",
            limit: snapshotRuntime.maxItems,
            observed: expectedTotal,
          },
        );
      }
    } else if (sourcePage.totalScanned !== expectedTotal) {
      throw capabilityError(
        "conflict",
        "snapshot item set changed during capture",
        { reason: "concurrent_modification", kind: "library" },
      );
    }
    if (sourcePage.items.length !== sourcePage.returned) {
      throw capabilityError(
        "execution_failed",
        "snapshot item hydration was incomplete",
        { phase: "read", recovery: "refresh_and_retry_new_operation" },
      );
    }
    for (const snapshot of snapshots) {
      captured.push({ ref: snapshot.ref, revision: snapshot.revision });
      if (captured.length > snapshotRuntime.maxItems) {
        throw capabilityError(
          "resource_limited",
          "snapshot item count exceeds the fixed maximum",
          {
            resource: "items",
            limit: snapshotRuntime.maxItems,
            observed: captured.length,
          },
        );
      }
    }
    if (!sourcePage.hasMore) break;
    if (!sourcePage.nextCursor) {
      throw capabilityError(
        "execution_failed",
        "snapshot capture continuation is missing",
        { phase: "read", recovery: "refresh_and_retry_new_operation" },
      );
    }
    cursor = sourcePage.nextCursor;
  }
  if (captured.length !== (expectedTotal || 0)) {
    throw capabilityError("conflict", "snapshot captured item count changed", {
      reason: "concurrent_modification",
      kind: "library",
    });
  }
  // Validate captured membership and revisions before publishing a session.
  // Counts alone miss edits to pages read earlier in the capture.
  cursor = undefined;
  let verified = 0;
  for (;;) {
    const source = await withZoteroHostSlice(control, () =>
      queryZoteroLibraryPage(
        {
          libraryId,
          limit: SNAPSHOT_CAPTURE_PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        },
        {
          defaultLibraryId: libraryId,
          defaultLimit: SNAPSHOT_CAPTURE_PAGE_SIZE,
          maxLimit: SNAPSHOT_CAPTURE_PAGE_SIZE,
        },
      ),
    );
    const page = {
      total: source.totalScanned,
      hasMore: source.hasMore,
      nextCursor: source.nextCursor,
      items: await mapZoteroHostTargets(source.items, control, (item) => {
        const snapshot = serializeLibrarySyncSnapshotItem(item);
        return { ref: snapshot.ref, revision: snapshot.revision };
      }),
    };
    if (
      page.total !== captured.length ||
      page.items.some((item, index) => {
        const expected = captured[verified + index];
        return (
          !expected ||
          item.ref.key !== expected.ref.key ||
          item.ref.libraryId !== expected.ref.libraryId ||
          item.revision !== expected.revision
        );
      })
    ) {
      throw capabilityError(
        "conflict",
        "snapshot source changed during capture",
        {
          reason: "concurrent_modification",
          kind: "library",
        },
      );
    }
    verified += page.items.length;
    if (!page.hasMore) break;
    if (!page.nextCursor) throw canonicalReadFailure("item");
    cursor = page.nextCursor;
  }
  if (verified !== captured.length) {
    throw capabilityError(
      "conflict",
      "snapshot membership changed during capture",
      {
        reason: "concurrent_modification",
        kind: "library",
      },
    );
  }
  captured.sort((left, right) =>
    `${left.ref.libraryId}\n${left.ref.key}`.localeCompare(
      `${right.ref.libraryId}\n${right.ref.key}`,
    ),
  );
  const seen = new Set<string>();
  for (const item of captured) {
    const identity = `${item.ref.libraryId}\n${item.ref.key}`;
    if (seen.has(identity)) {
      throw capabilityError(
        "conflict",
        "snapshot captured duplicate item identity",
        { reason: "ambiguous_state", kind: "library" },
      );
    }
    seen.add(identity);
  }
  const basisDigest = hashSynthesisContractCanonicalJson({
    libraryId,
    items: captured,
  });
  return { items: captured, basisDigest };
}

async function openSnapshotSession(
  args: {
    libraryId: number;
    batchSize: number;
    ownerId: string;
  },
  control: WorkflowCallControl = {},
) {
  throwIfWorkflowCallCanceled(control);
  const now = snapshotRuntime.now();
  purgeExpiredSnapshotSessions(now);
  if (snapshotSessions.size >= SNAPSHOT_ACTIVE_SESSION_LIMIT) {
    throw capabilityError(
      "resource_limited",
      "too many snapshot sessions are active",
      {
        resource: "entries",
        limit: SNAPSHOT_ACTIVE_SESSION_LIMIT,
        observed: snapshotSessions.size,
      },
    );
  }
  const capture = await captureSnapshotItems(args.libraryId, control);
  throwIfWorkflowCallCanceled(control);
  const snapshotId = uniqueSnapshotToken("snapshot");
  const session: ZoteroHostSnapshotSession = {
    processId: snapshotProcessId,
    snapshotId,
    ownerId: args.ownerId,
    libraryId: args.libraryId,
    batchSize: args.batchSize,
    createdAt: now,
    expiresAt: now + ZOTERO_LIBRARY_SNAPSHOT_TTL_MS,
    items: capture.items,
    basisDigest: capture.basisDigest,
    deliveredItems: 0,
    deliveredBatches: 0,
    expectedCursor: null,
    expectedOffset: 0,
  };
  snapshotSessions.set(snapshotId, session);
  return session;
}

function snapshotSessionOrThrow(args: {
  snapshotId: string;
  ownerId: string;
  libraryId: number;
  batchSize?: number;
  cursor: string;
}) {
  const session = snapshotSessions.get(args.snapshotId);
  if (!session || session.processId !== snapshotProcessId) {
    throw capabilityError(
      "invalid_ref",
      "snapshot identity is invalid for this Host process",
      { kind: "library", reason: "expired" },
    );
  }
  const now = snapshotRuntime.now();
  if (now > session.expiresAt) {
    snapshotSessions.delete(session.snapshotId);
    throw capabilityError("invalid_ref", "snapshot session has expired", {
      kind: "library",
      reason: "expired",
    });
  }
  if (session.ownerId !== args.ownerId) {
    throw capabilityError(
      "invalid_ref",
      "snapshot identity belongs to another caller",
      { kind: "library", reason: "foreign_scope" },
    );
  }
  if (session.libraryId !== args.libraryId) {
    snapshotSessions.delete(session.snapshotId);
    throw capabilityError("invalid_ref", "snapshot library basis changed", {
      kind: "library",
      reason: "foreign_scope",
    });
  }
  const batchSize = snapshotBatchSize(args.batchSize, session.batchSize);
  if (batchSize !== session.batchSize) {
    snapshotSessions.delete(session.snapshotId);
    throw capabilityError("conflict", "snapshot batch basis changed", {
      reason: "revision_mismatch",
      kind: "library",
    });
  }
  if (!session.expectedCursor || args.cursor !== session.expectedCursor) {
    snapshotSessions.delete(session.snapshotId);
    throw capabilityError("invalid_ref", "snapshot cursor is invalid", {
      kind: "library",
      reason: "forged",
    });
  }
  session.expectedCursor = null;
  return session;
}

function cancelLibrarySnapshot(
  snapshotId: string,
  scope?: ZoteroHostLibrarySnapshotCallerScope,
): ZoteroLibrarySnapshotIncompleteResultDto {
  const normalizedId = trimText(snapshotId, 256);
  const session = snapshotSessions.get(normalizedId);
  if (!session || session.processId !== snapshotProcessId) {
    throw capabilityError("invalid_ref", "snapshot identity is invalid", {
      kind: "library",
      reason: "expired",
    });
  }
  if (session.ownerId !== snapshotOwnerId(scope)) {
    throw capabilityError(
      "invalid_ref",
      "snapshot identity belongs to another caller",
      { kind: "library", reason: "foreign_scope" },
    );
  }
  snapshotSessions.delete(session.snapshotId);
  return {
    outcome: "canceled",
    snapshotId: session.snapshotId,
    deliveredItems: session.deliveredItems,
    deliveredBatches: session.deliveredBatches,
  };
}

async function readSnapshotSession(
  session: ZoteroHostSnapshotSession,
  control: WorkflowCallControl = {},
): Promise<ZoteroHostLibrarySyncSnapshotResponse> {
  const offset = session.expectedOffset;
  const captured = session.items.slice(offset, offset + session.batchSize);
  const items: ZoteroHostLibrarySyncSnapshotItemDto[] = [];
  try {
    const serialized = await mapZoteroHostTargets(
      captured,
      control,
      (expected) => {
        const item = resolveItem(expected.ref);
        if (!item) {
          throw capabilityError(
            "conflict",
            "snapshot item disappeared after capture",
            { reason: "concurrent_modification", kind: "library" },
          );
        }
        const value = serializeLibrarySyncSnapshotItem(item);
        if (value.revision !== expected.revision) {
          throw capabilityError(
            "conflict",
            "snapshot item revision changed after capture",
            { reason: "revision_mismatch", kind: "library" },
          );
        }
        return value;
      },
    );
    items.push(...serialized);
    throwIfWorkflowCallCanceled(control);
  } catch (error) {
    snapshotSessions.delete(session.snapshotId);
    throw error;
  }
  session.deliveredItems += items.length;
  session.deliveredBatches += 1;
  const batchIndex = session.deliveredBatches - 1;
  const nextOffset = offset + items.length;
  const hasMore = nextOffset < session.items.length;
  const base = {
    schema: ZOTERO_LIBRARY_SNAPSHOT_SCHEMA,
    snapshotId: session.snapshotId,
    libraryId: session.libraryId,
    scope: ZOTERO_LIBRARY_SNAPSHOT_SCOPE,
    order: ZOTERO_LIBRARY_SNAPSHOT_ORDER,
    batchSize: session.batchSize,
    batchIndex,
    items,
    returned: items.length,
    deliveredItems: session.deliveredItems,
    deliveredBatches: session.deliveredBatches,
  };
  if (hasMore) {
    const nextCursor = uniqueSnapshotToken("cursor");
    session.expectedCursor = nextCursor;
    session.expectedOffset = nextOffset;
    return {
      ...base,
      outcome: "active",
      nextCursor,
      hasMore: true,
    };
  }
  const completedAt = new Date(snapshotRuntime.now()).toISOString();
  const completionEvidence = {
    snapshotId: session.snapshotId,
    schema: ZOTERO_LIBRARY_SNAPSHOT_SCHEMA,
    libraryId: session.libraryId,
    scope: ZOTERO_LIBRARY_SNAPSHOT_SCOPE,
    totalItems: session.items.length,
    totalBatches: session.deliveredBatches,
    order: ZOTERO_LIBRARY_SNAPSHOT_ORDER,
    contentDigest: hashSynthesisContractCanonicalJson({
      schema: ZOTERO_LIBRARY_SNAPSHOT_SCHEMA,
      snapshotId: session.snapshotId,
      libraryId: session.libraryId,
      scope: ZOTERO_LIBRARY_SNAPSHOT_SCOPE,
      order: ZOTERO_LIBRARY_SNAPSHOT_ORDER,
      items: session.items,
    }),
    completedAt,
  };
  snapshotSessions.delete(session.snapshotId);
  return {
    ...base,
    outcome: "completed",
    nextCursor: null,
    hasMore: false,
    completionEvidence,
  };
}

async function syncLibrarySnapshot(
  args: ZoteroHostLibrarySyncSnapshotRequest,
  scope?: ZoteroHostLibrarySnapshotCallerScope,
  control: WorkflowCallControl = {},
): Promise<ZoteroHostLibrarySyncSnapshotResponse> {
  throwIfWorkflowCallCanceled(control);
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw capabilityError("invalid_request", "snapshot request is invalid", {
      reason: "invalid_type",
    });
  }
  const libraryId = snapshotLibraryId(args.libraryId);
  const ownerId = snapshotOwnerId(scope);
  const snapshotId = trimText(args.snapshotId, 256);
  const cursor = trimText(args.cursor, 256);
  if ((snapshotId && !cursor) || (!snapshotId && cursor)) {
    throw capabilityError(
      "invalid_request",
      "snapshotId and cursor must be supplied together",
      { reason: "invalid_combination" },
    );
  }
  const session = snapshotId
    ? snapshotSessionOrThrow({
        snapshotId,
        ownerId,
        libraryId,
        batchSize: args.batchSize,
        cursor,
      })
    : await openSnapshotSession(
        {
          libraryId,
          batchSize: snapshotBatchSize(args.batchSize),
          ownerId,
        },
        control,
      );
  return readSnapshotSession(session, control);
}

async function readinessAudit(
  args: ZoteroHostLibraryReadinessAuditArgs = {},
  control: WorkflowCallControl = {},
): Promise<ZoteroHostLibraryReadinessAuditResponse> {
  throwIfWorkflowCallCanceled(control);
  const selection = await withZoteroHostSlice(control, () =>
    selectLibraryItemPage(args),
  );
  const checks = normalizeReadinessChecks(args.checks);
  const missingOnly = parseBooleanInput(args.missingOnly ?? args.missing_only);
  const items: ZoteroHostLibraryReadinessItemDto[] = [];
  let sliceStartedAt = Date.now();
  let sliceProcessed = 0;
  for (const item of selection.page) {
    throwIfWorkflowCallCanceled(control);
    const dto = await serializeLibraryReadinessItem(
      item as LibraryArtifactItem,
      checks,
      {
        runNativeSlice: (run) => withZoteroHostSlice(control, run),
        checkCanceled: () => throwIfWorkflowCallCanceled(control),
      },
    );
    throwIfWorkflowCallCanceled(control);
    if (!missingOnly || dto.missing.length > 0) {
      items.push(dto);
    }
    sliceProcessed += 1;
    if (shouldYieldHostSlice(sliceStartedAt, sliceProcessed)) {
      await yieldToEventLoop();
      sliceStartedAt = Date.now();
      sliceProcessed = 0;
    }
  }
  throwIfWorkflowCallCanceled(control);
  return {
    schema: "zotero.library.readiness_audit.v1",
    generatedAt: new Date().toISOString(),
    checks,
    missingOnly,
    items,
    nextCursor: selection.nextCursor,
    hasMore: selection.hasMore,
    returned: items.length,
    totalScanned: selection.totalScanned,
    filters: selection.filters,
  };
}

async function getArtifactReadiness(
  refs: ZoteroHostItemRefInput[],
  control: WorkflowCallControl = {},
  options: ZoteroHostArtifactReadinessOptions = {},
): Promise<ZoteroHostArtifactReadinessItemDto[]> {
  if (!Array.isArray(refs) || refs.length === 0 || refs.length > 100) {
    throw capabilityError("invalid_request", "artifact refs are invalid", {
      reason: "invalid_value",
    });
  }
  const items = await withZoteroHostSlice(control, () =>
    refs.map((ref) => {
      const item = requireItem(ref);
      if (canonicalItemKind(item) !== "regular") {
        throw capabilityError("invalid_request", "item is not regular", {
          reason: "invalid_type",
          field: "itemRef",
        });
      }
      return item as LibraryArtifactItem;
    }),
  );
  const result: ZoteroHostArtifactReadinessItemDto[] = [];
  // The shared gate still serializes native Zotero access. A few generated
  // reads can overlap their detached payload I/O without filling that queue.
  const batchSize = options.generatedOnly ? 5 : 1;
  for (let offset = 0; offset < items.length; offset += batchSize) {
    throwIfWorkflowCallCanceled(control);
    const batch = await Promise.allSettled(
      items.slice(offset, offset + batchSize).map(async (item) => {
        const readiness = await resolveLibraryArtifactReadiness(item, {
          runNativeSlice: (run) => withZoteroHostSlice(control, run),
          checkCanceled: () => throwIfWorkflowCallCanceled(control),
          includeAttachments: !options.generatedOnly,
        });
        return {
          ref: canonicalItemRef(item),
          state: readiness.state,
          artifacts: readiness.artifacts,
          literatureScore: readiness.literatureScore,
        };
      }),
    );
    throwIfWorkflowCallCanceled(control);
    for (const entry of batch) {
      if (entry.status === "rejected") throw entry.reason;
      result.push(entry.value);
    }
  }
  return result;
}

function normalizeReadinessChecks(value: unknown) {
  const raw = Array.isArray(value)
    ? value
    : trimText(value)
      ? trimText(value)
          .split(",")
          .map((entry) => entry.trim())
      : LIBRARY_READINESS_CHECKS;
  const checks = raw.filter((entry): entry is ZoteroHostLibraryReadinessCheck =>
    LIBRARY_READINESS_CHECKS.includes(entry as ZoteroHostLibraryReadinessCheck),
  );
  return checks.length ? Array.from(new Set(checks)) : LIBRARY_READINESS_CHECKS;
}

async function serializeLibraryReadinessItem(
  item: LibraryArtifactItem,
  checks: ZoteroHostLibraryReadinessCheck[],
  options: LibraryArtifactReadOptions = {},
): Promise<ZoteroHostLibraryReadinessItemDto> {
  const artifactReadiness = await resolveLibraryArtifactReadiness(
    item,
    options,
  );
  const summary = options.runNativeSlice
    ? await options.runNativeSlice(() => serializeLibraryItemSummary(item))
    : serializeLibraryItemSummary(item);
  const readiness = {
    pdf: artifactReadiness.pdf.present ? "present" : "missing",
    markdown: artifactReadiness.sourceMarkdown.present ? "present" : "missing",
    analysis: artifactReadiness.generated.complete ? "present" : "missing",
  } satisfies ZoteroHostLibraryReadinessItemDto["readiness"];
  const missing = checks.filter((check) => readiness[check] === "missing");
  return {
    ...summary,
    readiness,
    missing,
    evidence: {
      artifacts: artifactReadiness.artifacts,
      artifactState: artifactReadiness.state,
      pdf: {
        present: artifactReadiness.pdf.present,
        filename: artifactReadiness.pdf.filename || undefined,
      },
      markdown: {
        present: artifactReadiness.sourceMarkdown.present,
        matchingStem:
          artifactReadiness.sourceMarkdown.matchingStem || undefined,
        markdownStemCount:
          artifactReadiness.sourceMarkdown.markdownStems.length,
      },
      analysis: {
        present: artifactReadiness.generated.complete,
        missingParts: artifactReadiness.generated.missingParts,
      },
    },
  };
}

function selectedRowFlag(row: any, method: string) {
  try {
    return typeof row?.[method] === "function" && row[method]() === true;
  } catch {
    return false;
  }
}

function serializeSelectedSource(row: any): CurrentViewSourceDto {
  const ref = row?.ref || {};
  const rowType = trimText(row?.type).toLowerCase();
  const isCollection =
    selectedRowFlag(row, "isCollection") || rowType === "collection";
  const id = parsePositiveInteger(
    ref?.id ?? ref?.collectionID ?? ref?.searchID,
  );
  const libraryId = normalizeLibraryId(ref?.libraryID ?? ref?.libraryId);
  const collection =
    isCollection && id ? resolveZotero().Collections?.get?.(id) : null;
  if (
    collection &&
    trimText((collection as any).key) &&
    !selectedRowFlag(row, "isSearch")
  ) {
    const serialized = serializeCollection(collection);
    return {
      kind: "collection",
      ref: { libraryId: serialized.libraryId, key: serialized.key },
      name: serialized.name,
      libraryId: serialized.libraryId,
    };
  }
  if (selectedRowFlag(row, "isSearch")) {
    return {
      kind: "saved-search",
      ref: { libraryId, key: trimText(ref?.key) },
      name: trimText(ref?.name ?? row?.name),
    };
  }
  if (
    selectedRowFlag(row, "isLibrary") ||
    selectedRowFlag(row, "isGroup") ||
    ["library", "group"].includes(trimText(row?.type).toLowerCase())
  ) {
    return {
      kind: "library",
      libraryId,
      ...(trimText(ref?.name ?? row?.name)
        ? { name: trimText(ref?.name ?? row?.name) }
        : {}),
    };
  }
  return {
    kind: "special",
    type:
      trimText(row?.type ?? row?.id ?? ref?.type).toLowerCase() || "unknown",
    ...(libraryId ? { libraryId } : {}),
    ...(trimText(ref?.name ?? row?.name)
      ? { label: trimText(ref?.name ?? row?.name) }
      : {}),
  };
}

function getCurrentViewSources(
  win = (globalThis as any).Zotero?.getMainWindow?.() ||
    (globalThis as any).window,
): CurrentViewSourceDto[] {
  if (!win) return [];
  return resolveSelectedLibraryTreeRows(win).map(serializeSelectedSource);
}

function buildCurrentViewFacts(win: _ZoteroTypes.MainWindow): {
  target: "library" | "reader";
  selectionEmpty: boolean;
  currentItem?: { ref: ZoteroHostItemRefInput; title?: string };
} {
  const selectedTabId = trimText((win as any).Zotero_Tabs?.selectedID);
  const tabRecord = selectedTabId
    ? (win as any).Zotero_Tabs?._getTab?.(selectedTabId)
    : null;
  const target =
    trimText(tabRecord?.type).toLowerCase() === "reader" ? "reader" : "library";
  const itemId = parsePositiveInteger(tabRecord?.tab?.data?.itemID);
  const readerItem = itemId ? resolveZotero().Items.get(itemId) : null;
  const selected: unknown =
    target === "reader"
      ? readerItem
      : (win as any).ZoteroPane?.getSelectedItems?.()?.[0];
  if (!selected) {
    return { target, selectionEmpty: true };
  }
  if (!isRawZoteroItem(selected)) throw canonicalReadFailure("item");
  const ref = canonicalItemRef(selected);
  const title = getItemTitle(selected);
  return {
    target,
    selectionEmpty: false,
    currentItem: { ref, ...(title ? { title } : {}) },
  };
}

function currentViewSourceLibraryId(source: CurrentViewSourceDto) {
  if (source.kind === "collection" || source.kind === "library") {
    return source.libraryId;
  }
  if (source.kind === "saved-search") return source.ref.libraryId;
  return source.libraryId;
}

async function getSelectedItems(
  request: SelectedItemsPageRequestDto = {},
  control: WorkflowCallControl = {},
  selectionWindow?: _ZoteroTypes.MainWindow,
): Promise<SelectedItemsPageDto> {
  const limit = Math.min(
    LIBRARY_LIST_LIMIT_MAX,
    Math.max(
      1,
      parsePositiveInteger(request.limit) || LIBRARY_LIST_LIMIT_DEFAULT,
    ),
  );
  const cursor = request.cursor
    ? decodeSelectedItemsCursor(request.cursor)
    : null;
  const win =
    (globalThis as any).Zotero?.getMainWindow?.() || (globalThis as any).window;
  const source = selectionWindow || win;
  const pane = source?.ZoteroPane;
  const tabs = source?.Zotero_Tabs;
  const tabID = tabs?.selectedID;
  const view = tabs?.selectedIsLibrary ? pane?.libraryView : undefined;
  if (!pane || typeof pane.getSelectedItems !== "function") {
    throw capabilityError("unavailable", "Zotero selection is unavailable", {
      reason: "navigation",
      kind: "item",
    });
  }
  const raw = await withZoteroHostSlice(control, () => {
    if (
      source.closed ||
      (view
        ? !view.loaded || !view.itemsView
        : tabs?.selectedID !== tabID || tabs?.selectedIsLibrary)
    ) {
      throw navigationUnavailableError("Selection source is unavailable");
    }
    try {
      return view ? view.itemsView.getSelectedItems() : pane.getSelectedItems();
    } catch {
      throw canonicalReadFailure("item");
    }
  });
  if (!Array.isArray(raw)) throw canonicalReadFailure("item");

  const refs: ZoteroHostItemRefInput[] = [];
  let sliceStartedAt = Date.now();
  let sliceProcessed = 0;
  for (let offset = 0; offset < raw.length; offset += 1) {
    throwIfWorkflowCallCanceled(control);
    const ref = await withZoteroHostSlice(control, () => {
      const item = raw[offset];
      if (!isRawZoteroItem(item)) throw canonicalReadFailure("item");
      return canonicalItemRef(item);
    });
    refs.push(ref);
    throwIfWorkflowCallCanceled(control);
    sliceProcessed += 1;
    if (shouldYieldHostSlice(sliceStartedAt, sliceProcessed)) {
      await yieldToEventLoop();
      sliceStartedAt = Date.now();
      sliceProcessed = 0;
    }
  }

  const basis = await selectedItemsBasis(refs);
  if (cursor && cursor.basis !== basis) {
    throw capabilityError(
      "conflict",
      "selection changed during page acquisition",
      { reason: "basis_mismatch", kind: "workflow_input" },
    );
  }
  const afterIndex = cursor?.afterIndex || 0;
  if (afterIndex > refs.length) {
    throw capabilityError(
      "invalid_request",
      "selection cursor is beyond the current selection",
      { reason: "invalid_value", field: "cursor" },
    );
  }

  const pageItems: SelectedItemSummaryDto[] = [];
  const pageEnd = Math.min(refs.length, afterIndex + limit);
  sliceStartedAt = Date.now();
  sliceProcessed = 0;
  for (let offset = afterIndex; offset < pageEnd; offset += 1) {
    throwIfWorkflowCallCanceled(control);
    const selected = await withZoteroHostSlice(control, () => {
      const item = raw[offset];
      if (!isRawZoteroItem(item)) throw canonicalReadFailure("item");
      const parentRef = canonicalParentRef(item);
      const title = getItemTitle(item);
      return {
        ref: refs[offset],
        itemType: String(item.itemType || ""),
        ...(title ? { title } : {}),
        ...(parentRef ? { parentRef } : {}),
      };
    });
    throwIfWorkflowCallCanceled(control);
    pageItems.push(selected);
    sliceProcessed += 1;
    if (shouldYieldHostSlice(sliceStartedAt, sliceProcessed)) {
      await yieldToEventLoop();
      sliceStartedAt = Date.now();
      sliceProcessed = 0;
    }
  }

  const hasMore = pageEnd < refs.length;
  return {
    items: pageItems,
    returned: pageItems.length,
    total: refs.length,
    hasMore,
    nextCursor: hasMore
      ? encodeSelectedItemsCursor({
          version: SELECTED_ITEMS_CURSOR_VERSION,
          basis,
          afterIndex: pageEnd,
        })
      : null,
  };
}

function getCurrentView(viewWindow?: _ZoteroTypes.MainWindow): CurrentViewDto {
  const win =
    viewWindow ||
    (globalThis as any).Zotero?.getMainWindow?.() ||
    (globalThis as any).window;
  if (!win?.ZoteroPane) {
    throw capabilityError("unavailable", "Zotero view context is unavailable", {
      reason: "navigation",
      kind: "library",
    });
  }
  const context = buildCurrentViewFacts(win);
  const selectedSources = getCurrentViewSources(win);
  const libraryIds = Array.from(
    new Set(
      [
        ...resolveSelectedLibraryIds(win),
        ...selectedSources.map(currentViewSourceLibraryId),
      ]
        .map(parsePositiveInteger)
        .filter((libraryId): libraryId is number => libraryId > 0),
    ),
  );
  const libraryId = libraryIds.length === 1 ? libraryIds[0] : 0;
  const selectedCollection =
    selectedSources.length === 1 && selectedSources[0]?.kind === "collection"
      ? selectedSources[0]
      : null;
  return {
    target: context.target,
    libraryIds,
    selectedSources,
    ...(libraryId ? { libraryId } : {}),
    selectionEmpty: context.selectionEmpty,
    ...(context.currentItem ? { currentItem: context.currentItem } : {}),
    ...(selectedCollection
      ? {
          currentCollection: {
            ref: {
              libraryId: selectedCollection.ref.libraryId,
              key: selectedCollection.ref.key,
            },
            name: selectedCollection.name,
          },
        }
      : {}),
  };
}

function resolveZoteroPane() {
  const win =
    (globalThis as any).Zotero?.getMainWindow?.() || (globalThis as any).window;
  const pane = win?.ZoteroPane;
  if (!pane) {
    throw navigationUnavailableError("Zotero pane navigation is unavailable");
  }
  return { win, pane };
}

function resolveNavigationPane(control: WorkflowCallControl = {}) {
  const win = control.target?.resolveAndValidate?.();
  throwIfWorkflowCallCanceled(control);
  const pane = win?.ZoteroPane;
  if (!win || win.closed || !pane) {
    throw navigationUnavailableError("Zotero pane navigation is unavailable");
  }
  return { win, pane };
}

function assertNavigationObject(value: unknown, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  ) {
    throw capabilityError(
      "invalid_request",
      "navigation input must be an object",
      {
        reason: "invalid_type",
      },
    );
  }
  const actual = Object.keys(value as object).sort();
  const expected = [...keys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, i) => key !== expected[i])
  ) {
    throw capabilityError(
      "invalid_request",
      "navigation input has unknown fields",
      {
        reason: "invalid_schema",
      },
    );
  }
}

function assertSavedSearchRef(
  ref: unknown,
): asserts ref is PortableSavedSearchRef {
  assertNavigationObject(ref, ["libraryId", "key"]);
  const candidate = ref as any;
  if (
    !Number.isSafeInteger(candidate.libraryId) ||
    candidate.libraryId <= 0 ||
    typeof candidate.key !== "string" ||
    !ZOTERO_OBJECT_KEY_PATTERN.test(candidate.key)
  ) {
    throw capabilityError("invalid_request", "saved search ref is invalid", {
      reason: "invalid_value",
      field: "ref",
    });
  }
}

function assertLibraryViewRef(
  ref: unknown,
): asserts ref is NavigationLibraryViewRef {
  assertNavigationObject(ref, ["libraryId", "view"]);
  const candidate = ref as any;
  const views = [
    "library",
    "trash",
    "duplicates",
    "unfiled",
    "retracted",
    "publications",
  ];
  if (
    !views.includes(candidate.view) ||
    !Number.isSafeInteger(candidate.libraryId) ||
    candidate.libraryId <= 0
  ) {
    throw capabilityError("invalid_request", "library view is invalid", {
      reason: "invalid_value",
      field: "view",
    });
  }
}

function navigationWindow(control: WorkflowCallControl = {}) {
  throwIfWorkflowCallCanceled(control);
  return resolveNavigationPane(control);
}

/**
 * Final synchronous boundary before the first UI effect: re-resolve the
 * captured window and caller signal (both may have been invalidated by
 * getters or await points already crossed) and require the same window before
 * notifying the trusted observer and dispatching the effect.
 */
function notifyNavigationEffectStarted(
  control: ZoteroNavigationCallControl,
  win: unknown,
) {
  const resolved = resolveNavigationPane(control);
  if (resolved.win !== win) {
    throw navigationUnavailableError("Zotero pane navigation is unavailable");
  }
  control.onEffectStarted?.();
}

async function focusZotero(
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  throwIfWorkflowCallCanceled(control);
  const { win } = navigationWindow(control);
  notifyNavigationEffectStarted(control, win);
  win.restore?.();
  win.focus?.();
  return { outcome: "focus_dispatched" };
}

async function runNavigationAdapter<T>(operation: () => T | Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw capabilityError("execution_failed", "Zotero navigation failed", {
      phase: "adapter",
      recovery: "none",
    });
  }
}

function libraryNavigation(control: ZoteroNavigationCallControl) {
  const { win, pane } = navigationWindow(control);
  const view = (pane as any).libraryView;
  const tabID = "libraryView" in pane ? view?.tabID : "zotero-pane";
  if (
    !tabID ||
    (view && !view.loaded) ||
    typeof win.Zotero_Tabs?.select !== "function"
  ) {
    throw navigationUnavailableError("Zotero Library tab is unavailable");
  }
  function check() {
    const current = navigationWindow(control);
    if (
      current.win !== win ||
      current.pane !== pane ||
      (view &&
        ((pane as any).libraryView !== view ||
          !view.loaded ||
          view.tabID !== tabID))
    ) {
      throw navigationUnavailableError("Zotero library view changed");
    }
  }
  async function activate() {
    check();
    notifyNavigationEffectStarted(control, win);
    if (win.Zotero_Tabs.selectedID !== tabID)
      await win.Zotero_Tabs.select(tabID, false);
    check();
  }
  return {
    win,
    pane,
    tree: view
      ? view.collectionsView
      : pane.collectionsView || pane.collectionsTree,
    activate,
    check,
  };
}

async function restoreAndFocusNavigationWindow(win: any) {
  win.restore?.();
  win.focus?.();
}

async function selectNavigationTreeRow(
  tree: any,
  rowId: string,
  allowFilterClear: boolean,
  check: () => void,
) {
  check();
  if (typeof tree?.selectByID !== "function") {
    throw navigationUnavailableError("Zotero collection tree is unavailable");
  }
  let selected = await tree.selectByID(rowId);
  check();
  if (
    selected === false &&
    allowFilterClear &&
    typeof tree.setFilter === "function"
  ) {
    await tree.setFilter("");
    check();
    selected = await tree.selectByID(rowId);
    check();
  }
  if (selected === false) {
    throw navigationUnavailableError(
      "Zotero collection-tree target is unavailable",
    );
  }
}

function assertNavigationTreeSelection(
  win: any,
  matches: (row: any) => boolean,
) {
  const rows = resolveSelectedLibraryTreeRows(win);
  if (rows.length !== 1 || !matches(rows[0])) {
    throw navigationUnavailableError(
      "Zotero navigation selection did not settle",
    );
  }
}

function rowLibraryId(row: any) {
  return normalizeLibraryId(row?.ref?.libraryID ?? row?.ref?.libraryId);
}

function matchesLibraryViewRow(row: any, target: NavigationLibraryViewRef) {
  if (rowLibraryId(row) !== target.libraryId) return false;
  if (target.view === "library") {
    return selectedRowFlag(row, "isLibrary") || selectedRowFlag(row, "isGroup");
  }
  const method: Record<NavigationLibraryViewRef["view"], string> = {
    library: "isLibrary",
    trash: "isTrash",
    duplicates: "isDuplicates",
    unfiled: "isUnfiled",
    retracted: "isRetracted",
    publications: "isPublications",
  };
  return selectedRowFlag(row, method[target.view]);
}

function viewUnsupportedError() {
  return new ZoteroHostCapabilityError(
    "unsupported_operation",
    "Zotero library view is unsupported",
    {
      memberOrOperation: "navigation.selectLibraryView",
      reason: "view_unsupported",
    },
  );
}

async function selectLibraryView(
  view: NavigationLibraryViewRef,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  assertLibraryViewRef(view);
  throwIfWorkflowCallCanceled(control);
  const { win, tree, activate, check } = libraryNavigation(control);
  const idPrefix: Record<string, string> = {
    library: "L",
    trash: "T",
    duplicates: "D",
    unfiled: "U",
    retracted: "R",
    publications: "P",
  };
  const id = `${idPrefix[view.view]}${view.libraryId}`;
  if (
    !resolveZotero().Libraries?.get?.(view.libraryId) ||
    typeof tree?.selectByID !== "function"
  ) {
    throw viewUnsupportedError();
  }
  await activate();
  if (
    ["retracted", "publications"].includes(view.view) &&
    typeof tree.expandLibrary === "function"
  ) {
    await tree.expandLibrary(view.libraryId);
  }
  await selectNavigationTreeRow(tree, id, false, check);
  assertNavigationTreeSelection(win, (row) => matchesLibraryViewRow(row, view));
  await restoreAndFocusNavigationWindow(win);
  return { outcome: "selected", target: view };
}

async function selectSavedSearch(
  ref: PortableSavedSearchRef,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  assertSavedSearchRef(ref);
  throwIfWorkflowCallCanceled(control);
  const zotero = resolveZotero();
  const search =
    zotero.Searches?.getByLibraryAndKey?.(ref.libraryId, ref.key) || null;
  if (!search) throw notFoundError("saved-search", ref);
  const { win, tree, activate, check } = libraryNavigation(control);
  const id = (search as any).id || (search as any).searchID;
  if (!id || typeof tree?.selectByID !== "function")
    throw navigationUnavailableError(
      "Zotero pane cannot select saved searches",
    );
  await activate();
  await selectNavigationTreeRow(tree, `S${id}`, true, check);
  assertNavigationTreeSelection(win, (row) => {
    if (!selectedRowFlag(row, "isSearch")) return false;
    const selected = row?.ref;
    return (
      normalizeLibraryId(selected?.libraryID ?? selected?.libraryId) ===
        ref.libraryId && trimText(selected?.key) === ref.key
    );
  });
  await restoreAndFocusNavigationWindow(win);
  return { outcome: "selected", target: ref };
}

async function selectCollectionCanonical(
  ref: ZoteroHostCollectionRefInput,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  assertPortableRef(ref, "collection");
  throwIfWorkflowCallCanceled(control);
  const collection = resolveCollection(ref);
  if (!collection) throw notFoundError("collection", ref);
  const { win, tree, activate, check } = libraryNavigation(control);
  const collectionId = parsePositiveInteger((collection as any).id);
  if (!collectionId || typeof tree?.selectByID !== "function")
    throw navigationUnavailableError("Zotero collection has no native id");
  await activate();
  await selectNavigationTreeRow(tree, `C${collectionId}`, true, check);
  const target = canonicalCollectionRef(collection);
  assertNavigationTreeSelection(win, (row) => {
    if (!selectedRowFlag(row, "isCollection")) return false;
    const selected = row?.ref;
    return (
      normalizeLibraryId(selected?.libraryID ?? selected?.libraryId) ===
        target.libraryId && trimText(selected?.key) === target.key
    );
  });
  await restoreAndFocusNavigationWindow(win);
  return { outcome: "selected", target };
}

async function revealItems(
  input: NavigationSelectionInputDto,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  assertNavigationObject(input, ["items"]);
  if (
    !Array.isArray(input.items) ||
    input.items.length < 1 ||
    input.items.length > 100
  ) {
    throw capabilityError(
      "invalid_request",
      "items must contain 1 to 100 refs",
      { reason: "invalid_value", field: "items" },
    );
  }
  throwIfWorkflowCallCanceled(control);
  const items: Zotero.Item[] = [];
  const seen = new Set<string>();
  let libraryId = 0;
  for (const ref of input.items) {
    const item = requireItem(ref);
    const kind = canonicalItemKind(item);
    if (!["regular", "note", "attachment"].includes(kind)) {
      throw new ZoteroHostCapabilityError(
        "unsupported_operation",
        "item kind cannot be revealed",
        {
          memberOrOperation: "navigation.revealItems",
          reason: "target_kind_unsupported",
        },
      );
    }
    const normalized = canonicalItemRef(item);
    const id = `${normalized.libraryId}:${normalized.key}`;
    if (seen.has(id))
      throw capabilityError("invalid_request", "duplicate item ref", {
        reason: "duplicate_value",
        field: "items",
      });
    seen.add(id);
    if (!libraryId) libraryId = normalized.libraryId;
    if (libraryId !== normalized.libraryId)
      throw capabilityError("invalid_request", "items must share a library", {
        reason: "invalid_combination",
        field: "items",
      });
    const deleted = Boolean(
      (item as any).isDeleted?.() ?? (item as any).deleted,
    );
    if (
      items.length &&
      deleted !==
        Boolean((items[0] as any).isDeleted?.() ?? (items[0] as any).deleted)
    ) {
      throw capabilityError(
        "invalid_request",
        "items must share active state",
        { reason: "invalid_combination", field: "items" },
      );
    }
    items.push(item);
  }
  const { win, pane, tree, activate, check } = libraryNavigation(control);
  if (
    typeof tree?.selectByID !== "function" ||
    typeof (pane.itemsView || tree.itemTreeView)?.selectItems !== "function"
  ) {
    throw navigationUnavailableError("Zotero pane cannot select items");
  }
  const itemIds = items.map((item) => parsePositiveInteger((item as any).id));
  if (itemIds.some((id) => !id)) {
    throw navigationUnavailableError("Zotero item has no native id");
  }
  await activate();
  let itemTree: any = pane.itemsView || tree.itemTreeView;
  await itemTree.waitForLoad?.();
  check();
  let selected = await itemTree.selectItems(itemIds);
  check();
  if (selected !== itemIds.length) {
    if (typeof itemTree?.setFilter === "function") {
      await itemTree.setFilter("search", "");
      check();
      await itemTree.setFilter("tags", []);
      check();
      selected = await itemTree.selectItems(itemIds);
      check();
    }
  }
  if (selected !== itemIds.length) {
    const deleted = Boolean(
      (items[0] as any).isDeleted?.() ?? (items[0] as any).deleted,
    );
    await selectNavigationTreeRow(
      tree,
      `${deleted ? "T" : "L"}${libraryId}`,
      false,
      check,
    );
    itemTree = pane.itemsView || tree.itemTreeView;
    if (typeof itemTree?.selectItems !== "function") {
      throw navigationUnavailableError("Zotero pane cannot select items");
    }
    await itemTree.waitForLoad?.();
    check();
    selected = await itemTree.selectItems(itemIds);
    check();
  }
  if (selected !== itemIds.length) {
    throw navigationUnavailableError("Zotero items are not jointly visible");
  }
  const selectedIds =
    typeof pane.getSelectedItems === "function"
      ? pane.getSelectedItems(true)
      : (pane.itemsView as any)?.getSelectedItems?.(true);
  const expectedIds = new Set(itemIds);
  if (
    !Array.isArray(selectedIds) ||
    selectedIds.length !== expectedIds.size ||
    selectedIds.some(
      (id: unknown) => !expectedIds.has(parsePositiveInteger(id)),
    )
  ) {
    throw navigationUnavailableError("Zotero item selection did not settle");
  }
  await restoreAndFocusNavigationWindow(win);
  return { outcome: "revealed", targets: items.map(canonicalItemRef) };
}

async function openCanonicalItem(
  ref: ZoteroHostItemRefInput,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  throwIfWorkflowCallCanceled(control);
  const item = requireItem(ref);
  const { win, pane, activate } = libraryNavigation(control);
  if (typeof pane.viewItems !== "function")
    throw navigationUnavailableError("Zotero pane cannot open items");
  await activate();
  await pane.viewItems([item]);
  await restoreAndFocusNavigationWindow(win);
  return { outcome: "dispatched", target: canonicalItemRef(item) };
}

async function openReaderLocation(
  location: ReaderLocation,
  control: ZoteroNavigationCallControl = {},
): Promise<NavigationResult> {
  if (!location || typeof location !== "object")
    throw capabilityError("invalid_request", "reader location is invalid", {
      reason: "invalid_type",
      field: "location",
    });
  const zotero = resolveZotero();
  let item: Zotero.Item;
  let nativeLocation: Record<string, unknown>;
  if (location.kind === "page") {
    assertNavigationObject(location, ["attachment", "kind", "pageIndex"]);
    assertPortableRef(location.attachment, "item");
    item = requireItem(location.attachment);
    if (!item.isPDFAttachment?.()) {
      throw invalidRefError(
        "item",
        "wrong_kind",
        "page locations require a PDF attachment",
      );
    }
    if (!Number.isSafeInteger(location.pageIndex) || location.pageIndex < 0)
      throw capabilityError("invalid_request", "page index is invalid", {
        reason: "invalid_value",
        field: "pageIndex",
      });
    nativeLocation = { pageIndex: location.pageIndex };
  } else if (location.kind === "annotation") {
    assertNavigationObject(location, ["annotation", "kind"]);
    assertPortableRef(location.annotation, "item");
    const annotation = requireItem(location.annotation);
    if (canonicalItemKind(annotation) !== "annotation") {
      throw invalidRefError(
        "item",
        "wrong_kind",
        "annotation ref does not identify an annotation",
      );
    }
    const parentId = parsePositiveInteger(
      (annotation as any).parentItemID ?? (annotation as any).parentID,
    );
    item = zotero.Items.get(parentId);
    if (!item || canonicalItemKind(item) !== "attachment") {
      throw invalidRefError(
        "item",
        "wrong_kind",
        "annotation has no supported parent attachment",
      );
    }
    nativeLocation = { annotationID: trimText((annotation as any).key) };
  } else if (location.kind === "epub") {
    assertNavigationObject(location, ["attachment", "cfi", "kind"]);
    assertPortableRef(location.attachment, "item");
    item = requireItem(location.attachment);
    if (!item.isEPUBAttachment?.()) {
      throw invalidRefError(
        "item",
        "wrong_kind",
        "EPUB locations require an EPUB attachment",
      );
    }
    if (
      typeof location.cfi !== "string" ||
      !location.cfi ||
      location.cfi.length > 4096
    )
      throw capabilityError("invalid_request", "EPUB CFI is invalid", {
        reason: "invalid_value",
        field: "cfi",
      });
    nativeLocation = {
      position: {
        type: "FragmentSelector",
        conformsTo: "http://www.idpf.org/epub/linking/cfi/epub-cfi.html",
        value: location.cfi,
      },
    };
  } else {
    throw capabilityError(
      "invalid_request",
      "reader location kind is invalid",
      { reason: "invalid_value", field: "kind" },
    );
  }

  const readerApi = zotero.Reader as any;
  const itemId = parsePositiveInteger((item as any).id);
  const { win } = navigationWindow(control);
  const tabs = win?.Zotero_Tabs as any;
  if (
    !itemId ||
    typeof readerApi?.getByTabID !== "function" ||
    typeof tabs?.getTabIDByItemID !== "function" ||
    typeof tabs?.select !== "function"
  ) {
    throw readerLocationUnsupported();
  }

  let tabId = tabs.getTabIDByItemID(itemId);
  let readerInstance = tabId ? readerApi.getByTabID(tabId) : undefined;
  let effectStarted = false;
  if (!readerInstance) {
    const library = zotero.Libraries?.get?.(
      normalizeLibraryId((item as any).libraryID),
    ) as any;
    await library?.waitForDataLoad?.("item");
    const exact = navigationWindow(control);
    if (exact.win !== win) throw readerLocationUnsupported();
    tabId = tabs.getTabIDByItemID(itemId);
    readerInstance = tabId ? readerApi.getByTabID(tabId) : undefined;
    if (!readerInstance) {
      if (
        typeof readerApi.open !== "function" ||
        typeof tabs.add !== "function" ||
        typeof tabs.markAsLoaded !== "function" ||
        typeof tabs._getTab !== "function" ||
        typeof zotero.getMainWindow !== "function" ||
        typeof zotero.getMainWindows !== "function"
      ) {
        throw readerLocationUnsupported();
      }
      const windows = zotero.getMainWindows();
      if (
        !Array.isArray(windows) ||
        !windows.includes(win) ||
        windows.some(
          (candidate: any) =>
            typeof candidate?.Zotero_Tabs?._getTab !== "function" ||
            typeof candidate?.document?.getElementById !== "function",
        )
      ) {
        throw readerLocationUnsupported();
      }
      const owns = (candidate: any, id: string) =>
        candidate.Zotero_Tabs._getTab(id)?.tab ||
        candidate.document.getElementById(id);
      if (
        tabId &&
        windows.some(
          (candidate: any) => candidate !== win && owns(candidate, tabId!),
        )
      ) {
        throw readerLocationUnsupported();
      }
      let reserved: any;
      if (tabId) {
        reserved = tabs._getTab(tabId)?.tab;
        const state =
          typeof tabs.parseTabType === "function"
            ? tabs.parseTabType(reserved?.type)
            : {
                tabContentType: reserved?.type?.split("-")[0],
                tabState: reserved?.type?.split("-")[1],
              };
        if (
          state?.tabContentType !== "reader" ||
          state?.tabState !== "unloaded" ||
          !win.document.getElementById(tabId)
        ) {
          throw readerLocationUnsupported();
        }
      } else {
        const windowCrypto = (win as { crypto?: Crypto }).crypto;
        const nativeUuid = (
          globalThis as {
            Services?: {
              uuid?: { generateUUID?: () => { toString(): string } };
            };
          }
        ).Services?.uuid;
        const randomUUID =
          typeof windowCrypto?.randomUUID === "function"
            ? () => windowCrypto.randomUUID()
            : typeof nativeUuid?.generateUUID === "function"
              ? () => nativeUuid.generateUUID!().toString().replace(/[{}]/g, "")
              : undefined;
        if (!randomUUID) {
          throw readerLocationUnsupported();
        }
        for (let attempts = 0; attempts < 8; attempts++) {
          const candidate = `zotero-agents-reader-${randomUUID()}`;
          if (
            !windows.some((candidateWindow: any) =>
              owns(candidateWindow, candidate),
            )
          ) {
            tabId = candidate;
            break;
          }
        }
        if (!tabId) throw readerLocationUnsupported();
      }

      if (navigationWindow(control).win !== win) {
        throw readerLocationUnsupported();
      }
      notifyNavigationEffectStarted(control, win);
      effectStarted = true;
      win.restore?.();
      win.focus?.();
      if (win.closed || zotero.getMainWindow() !== win) {
        throw readerLocationUnsupported();
      }
      if (!reserved) {
        const owned = tabs.add({
          id: tabId,
          type:
            typeof tabs.parseTabType === "function"
              ? "reader-loading"
              : "reader-unloaded",
          title:
            (item as any).getDisplayTitle?.() ||
            (item as any).getField?.("title") ||
            "",
          data: { itemID: itemId },
          select: false,
          preventJumpback: true,
        });
        if (
          owned?.id !== tabId ||
          owned?.container?.ownerDocument !== win.document ||
          !owned.container.isConnected
        ) {
          throw readerLocationUnsupported();
        }
        reserved = tabs._getTab(tabId)?.tab;
        if (!reserved) throw readerLocationUnsupported();
      }
      reserved.type = "reader-loading";
      // Focus/tab reservation is already a UI effect. Leave the target-window
      // tab in place on later failure; do not report cancellation or replay.
      readerInstance = await readerApi.open(itemId, nativeLocation, {
        tabID: tabId,
        allowDuplicate: true,
        openInBackground: true,
        preventJumpback: true,
      });
      readerInstance ||= readerApi.getByTabID(tabId);
    }
  }
  if (
    !readerInstance ||
    readerInstance._window !== win ||
    readerInstance.tabID !== tabId ||
    typeof readerInstance.navigate !== "function" ||
    !readerInstance._initPromise
  ) {
    throw readerLocationUnsupported();
  }
  await readerInstance._initPromise;
  if (!effectStarted) {
    const exact = navigationWindow(control);
    if (exact.win !== win) throw readerLocationUnsupported();
    notifyNavigationEffectStarted(control, win);
  } else if (win.closed || control.target?.resolveAndValidate?.() !== win) {
    throw readerLocationUnsupported();
  }
  if (effectStarted) tabs.markAsLoaded(tabId);
  await tabs.select(tabId, true);
  await readerInstance.navigate(nativeLocation);
  await restoreAndFocusNavigationWindow(win);
  return {
    outcome: "reader_location_dispatched",
    target: canonicalItemRef(item),
    location,
  };
}

function readerLocationUnsupported() {
  return new ZoteroHostCapabilityError(
    "unsupported_operation",
    "Reader location is unsupported",
    {
      memberOrOperation: "navigation.openReaderLocation",
      reason: "location_unsupported",
    },
  );
}

async function selectZoteroItems(
  items: Zotero.Item[],
  target?: { win: any; pane: any },
) {
  const itemIds = items
    .map((item) => parsePositiveInteger(item.id))
    .filter((id) => id > 0);
  if (itemIds.length === 0) {
    throw capabilityError("execution_failed", "item has no numeric id", {
      phase: "adapter",
      recovery: "none",
    });
  }
  const { win, pane } = target || resolveZoteroPane();
  if (itemIds.length === 1 && typeof pane.selectItem === "function") {
    await pane.selectItem(itemIds[0]);
  } else if (typeof pane.selectItems === "function") {
    await pane.selectItems(itemIds);
  } else {
    throw navigationUnavailableError("Zotero pane cannot select items");
  }
  win?.focus?.();
}

async function selectZoteroCollection(
  collection: Zotero.Collection,
  target?: { win: any; pane: any },
) {
  const collectionId = parsePositiveInteger(
    (collection as unknown as { id?: unknown }).id,
  );
  const collectionKey = trimText(
    (collection as unknown as { key?: unknown }).key,
  );
  const { win, pane } = target || resolveZoteroPane();
  const collectionsView = pane.collectionsView || pane.collectionsTree;
  if (typeof pane.selectCollection === "function") {
    await pane.selectCollection(collectionId || collectionKey);
  } else if (typeof collectionsView?.selectCollection === "function") {
    await collectionsView.selectCollection(collectionId || collectionKey);
  } else if (typeof collectionsView?.selectByID === "function") {
    await collectionsView.selectByID(collectionId || collectionKey);
  } else {
    throw navigationUnavailableError("Zotero pane cannot select collections");
  }
  win?.focus?.();
}

function canonicalJsonPointerSpan(content: string, pointer: string) {
  if (!pointer.startsWith("/") || pointer.length > 128) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }
  const segments = pointer
    .slice(1)
    .split("/")
    .map((segment) => {
      if (/~(?![01])/u.test(segment)) return null;
      return segment.replaceAll("~1", "/").replaceAll("~0", "~");
    });
  if (segments.some((segment) => segment === null)) return null;
  const visit = (
    current: unknown,
    depth: number,
    start: number,
  ): { start: number; end: number } | null => {
    if (depth === segments.length) {
      return {
        start,
        end: start + canonicalizeSynthesisContractJson(current).length,
      };
    }
    const segment = segments[depth]!;
    if (!current || typeof current !== "object") return null;
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/u.test(segment)) return null;
      const target = Number(segment);
      if (!Number.isSafeInteger(target) || target >= current.length)
        return null;
      let childStart = start + 1;
      for (let index = 0; index < current.length; index += 1) {
        if (index === target)
          return visit(current[index], depth + 1, childStart);
        childStart +=
          canonicalizeSynthesisContractJson(current[index]).length + 1;
      }
      return null;
    }
    const record = current as Record<string, unknown>;
    let childStart = start + 1;
    for (const key of Object.keys(record).sort()) {
      const valueStart =
        childStart + canonicalizeSynthesisContractJson(key).length + 1;
      if (key === segment) return visit(record[key], depth + 1, valueStart);
      childStart =
        valueStart + canonicalizeSynthesisContractJson(record[key]).length + 1;
    }
    return null;
  };
  return visit(value, 0, 0);
}

// Pure location/UTF-16/JSON-pointer validation over an already loaded full source
// content. `readEvidenceSource` and cached search revalidation both resolve match
// spans through this single rule set, so cached validation never re-reads a source
// and never drifts from the read path.
function validateEvidenceSourceLocation(
  descriptor: SynthesisHostEvidenceDescriptor,
  content: string,
  location: SynthesisHostEvidenceLocation,
): { start: number; end: number } | null {
  const { start, end } = location.range;
  let selectedSpan: { start: number; end: number } | null = null;
  if (descriptor.source.kind === "analysis") {
    if (
      location.unit !== "analysis_field" ||
      typeof location.field !== "string"
    )
      return null;
    if (location.field === "$") {
      selectedSpan = { start: 0, end: content.length };
    } else {
      selectedSpan = canonicalJsonPointerSpan(content, location.field);
      if (selectedSpan) {
        const leaf = JSON.parse(
          content.slice(selectedSpan.start, selectedSpan.end),
        );
        if (leaf !== null && typeof leaf === "object") selectedSpan = null;
      }
    }
  }
  if (
    start < 0 ||
    end <= start ||
    end > content.length ||
    (start > 0 &&
      content.charCodeAt(start) >= 0xdc00 &&
      content.charCodeAt(start) <= 0xdfff) ||
    (end < content.length &&
      content.charCodeAt(end) >= 0xdc00 &&
      content.charCodeAt(end) <= 0xdfff) ||
    (descriptor.source.kind === "metadata" &&
      (location.unit !== "field" ||
        location.field !== descriptor.source.field)) ||
    (descriptor.source.kind === "fulltext" &&
      ((location.unit !== "paragraph" &&
        location.unit !== "list_item" &&
        location.unit !== "table_row") ||
        location.field !== null)) ||
    (descriptor.source.kind === "analysis" &&
      (!selectedSpan || start < selectedSpan.start || end > selectedSpan.end))
  ) {
    return null;
  }
  return { start, end };
}

// Identity of one catalog entry: item + source version + canonical source hash.
// Search builds one descriptor map per request from these keys instead of scanning
// the descriptor list for every match.
function evidenceDescriptorIdentityKey(
  itemRef: { libraryId: number; key: string },
  sourceVersion: string,
  source: SynthesisHostEvidenceDescriptor["source"],
) {
  return `${itemRef.libraryId}:${itemRef.key}:${sourceVersion}:${hashSynthesisContractCanonicalJson(source)}`;
}

export function createZoteroHostCapabilityBroker(
  selectionWindow?: () => _ZoteroTypes.MainWindow,
  options?: {
    lexicalPort?: NativeSynthesisLibraryLexicalPort;
    retrievalPort?: NativeSynthesisLibraryLexicalPort & {
      getPublication(): Promise<string | null>;
    };
    now?: () => number;
    acquisition?: AcquisitionDependencies;
  },
): ZoteroHostCapabilityBroker {
  type EvidenceCatalogCursor = {
    basis: string;
    libraryOffset: number;
    itemOffset: number;
    queryCursor: string;
    pendingItemRefs: ZoteroHostItemRefInput[];
    pendingItemOffset: number;
    pendingDescriptors: SynthesisHostEvidenceDescriptor[];
    fieldOffset: number;
    emitted: SynthesisHostEvidenceDescriptor[];
    rounds: number;
    expiresAt: number;
  };
  const evidenceCursors = new Map<string, EvidenceCatalogCursor>();
  // Bound concurrent catalog state. Each cursor expires after 60s of inactivity.
  const evidenceCursorLimit = 256;
  const searchNow = options?.now ?? Date.now;
  // Real wall-clock budget for one searchItems call. It deliberately reads Date.now
  // instead of the injectable searchNow test clock so paging, catalog rescans and
  // per-source reads stay bounded in production; in-flight reads always settle
  // before the budget is enforced so native slots are never force-released.
  const librarySearchBudgetMs = synthesisProductionOperationDeadlineMs(
    "library.retrieval.execute",
  );
  const lexicalPort =
    options?.lexicalPort ?? createNativeSynthesisLibraryLexicalPort();
  const retrievalPort =
    options?.retrievalPort ??
    (options?.lexicalPort
      ? undefined
      : createNativeSynthesisLibraryRetrievalPort());
  type LibrarySearchRound = {
    semanticDescriptors: SynthesisHostEvidenceDescriptor[];
    requestBasis: string;
    publication: string | null;
    scope: SynthesisHostEvidenceScope;
    descriptors: SynthesisHostEvidenceDescriptor[];
    // The native execution's own catalog basis. Cursor revalidation must key off
    // this frozen value, never off whether the continuation rescan happened to
    // complete, so a truncated original basis is never promoted to a full-directory
    // comparison and a complete original basis is never demoted to a prefix check.
    catalogLimited: boolean;
    result: LibraryItemSearchResultDto;
    itemRevisions: Map<string, string>;
    expiresAt: number;
  };
  const searchRounds = new Map<
    string,
    { round: LibrarySearchRound; offset: number }
  >();
  const searchConflict = () =>
    capabilityError("conflict", "Library search basis changed", {
      reason: "basis_mismatch",
    });
  const publishSearchPage = (
    round: LibrarySearchRound,
    offset: number,
    limit: number,
  ) => {
    const end = Math.min(offset + limit, round.result.results.length);
    const hasMore = end < round.result.results.length;
    let nextCursor: string | null = null;
    if (hasMore) {
      for (const [token, entry] of searchRounds) {
        if (entry.round.expiresAt <= searchNow()) searchRounds.delete(token);
      }
      while (searchRounds.size >= 8) {
        searchRounds.delete(searchRounds.keys().next().value!);
      }
      nextCursor = `library-search:${searchNow().toString(36)}:${Math.random().toString(36).slice(2)}`;
      searchRounds.set(nextCursor, { round, offset: end });
    }
    return JSON.parse(
      JSON.stringify({
        ...round.result,
        results: round.result.results.slice(offset, end),
        nextCursor,
        hasMore,
      }),
    ) as LibraryItemSearchResultDto;
  };
  const emptySearch = (
    input: LibraryItemSearchRequestDto,
    unavailable = false,
  ): LibraryItemSearchResultDto => {
    const kinds = input.sourceKinds ?? ["metadata", "fulltext", "analysis"];
    const source = (kind: "metadata" | "fulltext" | "analysis") => ({
      status: !kinds.includes(kind)
        ? ("not_requested" as const)
        : unavailable
          ? ("unavailable" as const)
          : ("complete" as const),
      sourcesScanned: 0,
    });
    return {
      results: [],
      status: unavailable ? "unavailable" : "completed",
      method: "lexical",
      coverage: {
        kind: "library",
        sources: {
          metadata: source("metadata"),
          fulltext: source("fulltext"),
          analysis: source("analysis"),
        },
      },
      issues: unavailable
        ? [{ code: "source_unavailable", sourceKind: null, affectedCount: 1 }]
        : [],
      total: unavailable ? null : 0,
      nextCursor: null,
      hasMore: false,
    };
  };
  const searchItems = async (
    input: LibraryItemSearchRequestDto,
    control: WorkflowCallControl = {},
  ): Promise<LibraryItemSearchResultDto> => {
    throwIfWorkflowCallCanceled(control);
    const deadlineAt = Date.now() + librarySearchBudgetMs;
    // Enforced only at settle points between reads/passes, so a started file read
    // always completes before the budget is checked.
    const assertSearchBudget = () => {
      throwIfWorkflowCallCanceled(control);
      if (Date.now() > deadlineAt)
        throw capabilityError(
          "resource_limited",
          "Library search deadline exceeded",
          { resource: "duration_ms", limit: librarySearchBudgetMs },
        );
    };
    let request: LibraryItemSearchRequestDto;
    try {
      request = rebuildSynthesisEvidenceSearchRequest(input);
    } catch {
      throw capabilityError(
        "invalid_request",
        "Library search request is invalid",
        {
          reason: "invalid_value",
          field: "search",
        },
      );
    }
    const { cursor, ...criteria } = request;
    const normalized = {
      ...criteria,
      query: criteria.query.trim(),
      limit: criteria.limit ?? 25,
      maxResults: criteria.maxResults ?? 100,
      ...(criteria.libraryIds
        ? {
            libraryIds: [...new Set(criteria.libraryIds)].sort((a, b) => a - b),
          }
        : {}),
      ...(criteria.itemRefs
        ? {
            itemRefs: Array.from(
              new Map(
                criteria.itemRefs.map((ref) => [
                  `${ref.libraryId}:${ref.key}`,
                  ref,
                ]),
              ).values(),
            ).sort(
              (a, b) => a.libraryId - b.libraryId || a.key.localeCompare(b.key),
            ),
          }
        : {}),
      sourceKinds: [
        ...new Set<SynthesisSearchSourceKind>(
          criteria.sourceKinds ?? ["metadata", "fulltext", "analysis"],
        ),
      ].sort(),
    } satisfies LibraryItemSearchRequestDto;
    const { limit: _pageLimit, ...basisCriteria } = normalized;
    const requestBasis = hashSynthesisContractCanonicalJson(basisCriteria);
    if (cursor !== undefined) {
      const entry = searchRounds.get(cursor);
      if (
        !entry ||
        entry.round.expiresAt <= searchNow() ||
        entry.round.requestBasis !== requestBasis
      )
        throw searchConflict();
      if (entry.round.publication !== null) {
        try {
          if (
            !retrievalPort ||
            (await retrievalPort.getPublication()) !== entry.round.publication
          )
            throw searchConflict();
        } catch {
          throw searchConflict();
        }
      }
      const descriptors: SynthesisHostEvidenceDescriptor[] = [];
      const frozenKeys = entry.round.descriptors.map((descriptor) =>
        evidenceDescriptorIdentityKey(
          descriptor.itemRef,
          descriptor.sourceVersion,
          descriptor.source,
        ),
      );
      const frozenKeySet = new Set(frozenKeys);
      let catalogCursor: string | undefined;
      let rescanTruncated = false;
      // A limited original basis only ever proves its frozen prefix, so the scan
      // itself stops there instead of re-opening the captured scope.
      const collectLimit = entry.round.catalogLimited
        ? frozenKeys.length
        : Number.POSITIVE_INFINITY;
      for (let pageNumber = 0; pageNumber < 8; pageNumber++) {
        if (descriptors.length >= collectLimit) break;
        assertSearchBudget();
        let page: SynthesisHostEvidenceSourcesResult;
        try {
          page = await listEvidenceSources(
            {
              scope: entry.round.scope,
              sourceKinds: normalized.sourceKinds,
              scanMode: "retrieval",
              limit: Math.min(
                100,
                256 - descriptors.length,
                collectLimit - descriptors.length,
              ),
              ...(catalogCursor ? { cursor: catalogCursor } : {}),
            },
            { skipRevalidate: true },
          );
        } catch {
          throw searchConflict();
        }
        descriptors.push(...page.descriptors);
        if (descriptors.length >= collectLimit) break;
        if (!page.hasMore) break;
        if (descriptors.length >= 256 || pageNumber === 7) {
          rescanTruncated = true;
          break;
        }
        if (!page.nextCursor || page.nextCursor === catalogCursor)
          throw searchConflict();
        catalogCursor = page.nextCursor;
      }
      if (entry.round.catalogLimited) {
        // The frozen prefix must be reproduced in full; a short read or any prefix
        // change is a conflict. Truncation flags and scan issues are not part of the
        // basis, so a differently truncated rescan is not a conflict on its own.
        if (descriptors.length < frozenKeys.length) throw searchConflict();
        for (let index = 0; index < frozenKeys.length; index++) {
          const descriptor = descriptors[index]!;
          if (
            evidenceDescriptorIdentityKey(
              descriptor.itemRef,
              descriptor.sourceVersion,
              descriptor.source,
            ) !== frozenKeys[index]
          )
            throw searchConflict();
        }
      } else {
        // A complete original basis demands a complete rescan; a truncated one cannot
        // prove the full directory, so fail closed rather than degrade to a prefix.
        if (rescanTruncated) throw searchConflict();
        for (const descriptor of descriptors) {
          if (
            !frozenKeySet.has(
              evidenceDescriptorIdentityKey(
                descriptor.itemRef,
                descriptor.sourceVersion,
                descriptor.source,
              ),
            )
          )
            throw searchConflict();
        }
        if (descriptors.length !== frozenKeys.length) throw searchConflict();
      }
      for (const descriptor of [
        ...entry.round.descriptors,
        ...entry.round.semanticDescriptors,
      ]) {
        if (descriptor.contentLength > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16)
          continue;
        assertSearchBudget();
        const current = await readEvidenceSource({
          scope: entry.round.scope,
          descriptor,
        });
        if (current.outcome !== "available") throw searchConflict();
      }
      for (const hit of entry.round.result.results) {
        for (const match of hit.matches) {
          assertSearchBudget();
          const descriptor = [
            ...entry.round.descriptors,
            ...entry.round.semanticDescriptors,
          ].find(
            (candidate) =>
              evidenceDescriptorIdentityKey(
                candidate.itemRef,
                candidate.sourceVersion,
                candidate.source,
              ) ===
              evidenceDescriptorIdentityKey(
                hit.item.ref,
                match.sourceVersion,
                match.source,
              ),
          );
          if (!descriptor) throw searchConflict();
          const current = await readEvidenceSource({
            scope: entry.round.scope,
            descriptor,
            location: match.location,
          });
          if (current.outcome !== "available") throw searchConflict();
        }
        assertSearchBudget();
        const current = await withZoteroHostSlice(control, () => {
          const item = resolveItem(hit.item.ref);
          return item && canonicalItemState(item) === "active"
            ? canonicalItemVersion(item).revision
            : null;
        });
        if (
          current !==
          entry.round.itemRevisions.get(
            `${hit.item.ref.libraryId}:${hit.item.ref.key}`,
          )
        )
          throw searchConflict();
      }
      assertSearchBudget();
      return publishSearchPage(entry.round, entry.offset, normalized.limit);
    }
    const scope = await resolveEvidenceScope(normalized);
    assertSearchBudget();
    if (scope.itemRefs?.length === 0 || normalized.sourceKinds.length === 0) {
      return emptySearch(normalized);
    }
    let hasCandidate = false;
    if (scope.itemRefs) {
      for (const ref of scope.itemRefs) {
        assertSearchBudget();
        hasCandidate = await withZoteroHostSlice(control, () => {
          const item = resolveItem(ref);
          return Boolean(
            item?.isRegularItem?.() &&
            canonicalItemState(item) === "active" &&
            (!scope.itemType || String(item.itemType) === scope.itemType) &&
            (!scope.tag || canonicalTags(item).includes(scope.tag)) &&
            (!scope.collectionRef ||
              canonicalCollectionRefs(item).some(
                (collection) =>
                  collection.libraryId === scope.collectionRef!.libraryId &&
                  collection.key === scope.collectionRef!.key,
              )),
          );
        });
        if (hasCandidate) break;
      }
    } else {
      for (const libraryId of scope.libraryIds) {
        if (scope.collectionRef && scope.collectionRef.libraryId !== libraryId)
          continue;
        assertSearchBudget();
        const page = await listLibraryItems(
          {
            libraryId,
            ...(scope.collectionRef
              ? { collectionRef: scope.collectionRef }
              : {}),
            tag: scope.tag,
            itemType: scope.itemType,
            limit: 1,
          },
          control,
        );
        if (page.items.length) {
          hasCandidate = true;
          break;
        }
      }
    }
    if (!hasCandidate) return emptySearch(normalized);
    assertSearchBudget();
    let execution: NativeSynthesisLibraryLexicalResult;
    try {
      const executionRequest = { ...normalized, ...scope };
      if (retrievalPort) {
        try {
          execution = await retrievalPort.execute(executionRequest, control);
        } catch (error) {
          throwIfWorkflowCallCanceled(control);
          if (
            error instanceof SynthesisClientError &&
            (error.code === "conflict" ||
              error.code === "internal" ||
              error.code === "invalid_request" ||
              error.details?.sidecarCode === "request_canceled")
          ) {
            throw error;
          }
          const reason =
            error instanceof SynthesisClientError
              ? (error.details?.sidecarReason ?? error.details?.reason)
              : undefined;
          assertSearchBudget();
          execution = await lexicalPort.execute(executionRequest, control);
          execution.result = {
            ...execution.result,
            coverage: {
              ...execution.result.coverage,
              vector: {
                status: "unavailable",
                reason:
                  typeof reason === "string" &&
                  /^[a-z][a-z0-9_]{0,63}$/.test(reason)
                    ? reason
                    : "retrieval_unavailable",
              },
            },
            issues: [
              ...execution.result.issues,
              {
                code: "vector_unavailable",
                sourceKind: null,
                affectedCount: 1,
              },
            ],
          };
        }
      } else {
        execution = await lexicalPort.execute(executionRequest, control);
      }
    } catch (error) {
      throwIfWorkflowCallCanceled(control);
      if (error instanceof ZoteroHostCapabilityError) throw error;
      if (error instanceof SynthesisClientError && error.code === "conflict")
        throw searchConflict();
      if (
        error instanceof SynthesisClientError &&
        error.details?.sidecarCode === "request_canceled"
      ) {
        throw error;
      }
      if (error instanceof SynthesisClientError && error.code === "unavailable")
        return emptySearch(request, true);
      throw capabilityError(
        "execution_failed",
        "Library search execution failed",
        { phase: "read", recovery: "retry_same_operation" },
      );
    }
    if (
      hashSynthesisContractCanonicalJson(execution.scope) !==
      hashSynthesisContractCanonicalJson(scope)
    )
      throw searchConflict();
    // One identity map per request: matches resolve their descriptor by key instead
    // of rescanning and re-hashing the whole descriptor list, and each distinct
    // descriptor is read at most once per request.
    const descriptorMap = new Map<string, SynthesisHostEvidenceDescriptor>();
    const semanticDescriptors: SynthesisHostEvidenceDescriptor[] = [];
    for (const descriptor of execution.descriptors) {
      descriptorMap.set(
        evidenceDescriptorIdentityKey(
          descriptor.itemRef,
          descriptor.sourceVersion,
          descriptor.source,
        ),
        descriptor,
      );
    }
    const validatedSourceContent = new Map<string, string>();
    const itemRevisions = new Map<string, string>();
    const results: LibraryItemSearchResultDto["results"] = [];
    const projectionExpired = () => {
      throwIfWorkflowCallCanceled(control);
      return Date.now() > deadlineAt;
    };
    projection: for (const hit of execution.result.results) {
      if (projectionExpired()) break;
      for (const match of hit.matches) {
        const descriptorKey = evidenceDescriptorIdentityKey(
          hit.itemRef,
          match.sourceVersion,
          match.source,
        );
        let descriptor = descriptorMap.get(descriptorKey);
        if (
          !descriptor &&
          execution.result.method !== "lexical" &&
          normalized.sourceKinds.includes(match.source.kind) &&
          scope.libraryIds.includes(hit.itemRef.libraryId) &&
          (!scope.itemRefs ||
            scope.itemRefs.some(
              (ref) =>
                ref.libraryId === hit.itemRef.libraryId &&
                ref.key === hit.itemRef.key,
            ))
        ) {
          let cursor: string | undefined;
          do {
            if (projectionExpired()) break projection;
            const page = await listEvidenceSources({
              scope: { ...scope, itemRefs: [hit.itemRef] },
              sourceKinds: [match.source.kind],
              scanMode: "retrieval",
              limit: 100,
              cursor,
            });
            if (projectionExpired()) break projection;
            descriptor = page.descriptors.find(
              (row) =>
                evidenceDescriptorIdentityKey(
                  row.itemRef,
                  row.sourceVersion,
                  row.source,
                ) === descriptorKey,
            );
            cursor = page.nextCursor ?? undefined;
          } while (!descriptor && cursor);
          if (descriptor) {
            descriptorMap.set(descriptorKey, descriptor);
            semanticDescriptors.push(descriptor);
          }
        }
        if (!descriptor) throw searchConflict();
        if (descriptor.contentLength > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16) {
          const current = await readEvidenceSource({
            scope,
            descriptor,
            location: match.location,
          });
          if (projectionExpired()) break projection;
          if (
            current.outcome !== "available" ||
            current.location.range.start !== match.location.range.start ||
            current.location.range.end !== match.location.range.end
          )
            throw searchConflict();
        } else {
          let content = validatedSourceContent.get(descriptorKey);
          if (content === undefined) {
            const current = await readEvidenceSource({ scope, descriptor });
            if (projectionExpired()) break projection;
            if (current.outcome !== "available") throw searchConflict();
            content = current.content;
            validatedSourceContent.set(descriptorKey, content);
          }
          if (
            !validateEvidenceSourceLocation(descriptor, content, match.location)
          )
            throw searchConflict();
        }
      }
      const { summary, revision } = await withZoteroHostSlice(control, () => {
        const item = resolveItem(hit.itemRef);
        if (
          !item?.isRegularItem?.() ||
          canonicalItemState(item) !== "active" ||
          !scope.libraryIds.includes(hit.itemRef.libraryId)
        )
          throw searchConflict();
        return {
          summary: canonicalRegularSummary(item),
          revision: canonicalItemVersion(item).revision,
        };
      });
      if (projectionExpired()) break;
      itemRevisions.set(
        `${summary.ref.libraryId}:${summary.ref.key}`,
        revision,
      );
      results.push({ item: summary, matches: hit.matches });
    }
    const result: LibraryItemSearchResultDto = { ...execution.result, results };
    if (results.length < execution.result.results.length) {
      result.status = "limited";
      result.total = null;
      if (result.method !== "lexical") {
        result.coverage = {
          ...result.coverage,
          vector: { status: "limited", reason: "source_verification_timeout" },
        };
      }
      if (
        !result.issues.some((issue) => issue.code === "scan_budget_exhausted")
      ) {
        result.issues = [
          ...result.issues.slice(0, 7),
          { code: "scan_budget_exhausted", sourceKind: null, affectedCount: 1 },
        ];
      }
    }
    const round: LibrarySearchRound = {
      semanticDescriptors,
      requestBasis,
      publication:
        "publication" in execution && typeof execution.publication === "string"
          ? execution.publication
          : null,
      scope,
      descriptors: execution.descriptors,
      catalogLimited: execution.catalogLimited,
      itemRevisions,
      result,
      expiresAt: searchNow() + 60_000,
    };
    throwIfWorkflowCallCanceled(control);
    return publishSearchPage(round, 0, normalized.limit);
  };
  const resolveEvidenceScope = async (
    input: SynthesisHostEvidenceSourcesRequest["scope"],
  ): Promise<SynthesisHostEvidenceScope> => {
    const requestedIds =
      input.libraryIds ??
      (input.collectionRef ? [input.collectionRef.libraryId] : undefined);
    const libraryIds =
      requestedIds === undefined
        ? await withZoteroHostSlice(undefined, () => {
            const ids = getCurrentView(selectionWindow?.()).libraryIds;
            if (ids.length !== 1) {
              throw capabilityError(
                "invalid_request",
                "current Library scope is ambiguous",
                {
                  reason: "invalid_value",
                  field: "scope.libraryIds",
                },
              );
            }
            return ids;
          })
        : [...new Set(requestedIds)];
    if (
      !libraryIds.length ||
      libraryIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
    ) {
      throw capabilityError(
        "invalid_request",
        "Library scope is empty or invalid",
        {
          reason: "invalid_value",
          field: "scope.libraryIds",
        },
      );
    }
    const collectionRef = input.collectionRef;
    if (collectionRef && !libraryIds.includes(collectionRef.libraryId)) {
      throw capabilityError(
        "invalid_request",
        "collection is outside the Library scope",
        {
          reason: "invalid_value",
          field: "scope.collectionRef",
        },
      );
    }
    if (collectionRef) {
      await withZoteroHostSlice(undefined, () => {
        if (!resolveCollection(collectionRef)) {
          throw notFoundError("collection", collectionRef);
        }
      });
    }
    return {
      libraryIds,
      ...(collectionRef ? { collectionRef } : {}),
      ...(input.tag !== undefined ? { tag: input.tag } : {}),
      ...(input.itemType !== undefined ? { itemType: input.itemType } : {}),
      ...(input.itemRefs !== undefined
        ? {
            itemRefs: Array.from(
              new Map(
                input.itemRefs
                  .filter((ref) => libraryIds.includes(ref.libraryId))
                  .map((ref) => [`${ref.libraryId}:${ref.key}`, ref]),
              ).values(),
            ),
          }
        : {}),
    };
  };
  const metadataValue = (item: Zotero.Item, field: string) => {
    switch (field) {
      case "title":
        return canonicalTitle(item);
      case "abstract":
        return canonicalField(item, "abstractNote");
      case "creator":
        return canonicalCreators(item)
          .map((creator) =>
            creator.representation === "single_field"
              ? creator.name
              : [creator.firstName, creator.lastName].filter(Boolean).join(" "),
          )
          .join("\n");
      case "tags":
        return canonicalTags(item).join("\n");
      case "date":
        return canonicalField(item, "date");
      case "publicationTitle":
        return canonicalField(item, "publicationTitle");
      default:
        throw capabilityError(
          "invalid_request",
          "metadata evidence field is invalid",
          {
            reason: "invalid_value",
            field: "source.field",
          },
        );
    }
  };
  const metadataDescriptor = (
    item: Zotero.Item,
    field: string,
  ): SynthesisHostEvidenceDescriptor | null => {
    const content = metadataValue(item, field);
    if (!content) return null;
    if (content.length > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16) {
      throw capabilityError(
        "resource_limited",
        "metadata evidence source exceeds the limit",
        {
          resource: "characters",
          limit: SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16,
          observed: content.length,
        },
      );
    }
    const itemRef = canonicalItemRef(item);
    const source = { kind: "metadata" as const, field };
    return {
      itemRef,
      source,
      sourceVersion: hashSynthesisContractCanonicalJson({
        source,
        content,
      }),
      format: "text",
      contentLength: content.length,
    };
  };
  const artifactKinds = [
    "digest",
    "references",
    "citation-analysis",
    "literature-score",
  ] as const;
  const markdownExtensions = new Set(["md", "markdown", "mdown", "mkd"]);
  const addEvidenceIssue = (
    issues: SynthesisHostEvidenceSourcesResult["issues"],
    code: SynthesisHostEvidenceSourcesResult["issues"][number]["code"],
    sourceKind: SynthesisHostEvidenceSourcesResult["issues"][number]["sourceKind"],
  ) => {
    const existing = issues.find(
      (issue) => issue.code === code && issue.sourceKind === sourceKind,
    );
    if (existing) {
      existing.affectedCount = Math.min(100_000, existing.affectedCount + 1);
    } else if (issues.length < 20) {
      issues.push({ code, sourceKind, affectedCount: 1 });
    }
  };
  const readMarkdownBytes = async (path: string) => {
    const stat = await statRuntimePathStrict(path);
    if (!stat.exists || stat.isDir)
      return { outcome: "source_unavailable" as const };
    if (stat.size > 8 * 1024 * 1024)
      return { outcome: "source_read_failed" as const };
    const bytes = await readRuntimeBytes(path);
    if (bytes.byteLength > 8 * 1024 * 1024)
      return { outcome: "source_read_failed" as const };
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { outcome: "source_read_failed" as const };
    }
    if (content.length > SYNTHESIS_MARKDOWN_SOURCE_MAX_UTF16)
      return { outcome: "source_read_failed" as const };
    return { outcome: "available" as const, bytes, content };
  };
  const readCanonicalAnalysis = async (
    parentRef: ZoteroHostItemRefInput,
    artifactType: (typeof artifactKinds)[number],
    maximum = SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16,
  ): Promise<{
    descriptor: SynthesisHostEvidenceDescriptor;
    content: string;
  } | null> => {
    const singleton = await managedSingleton(
      parentRef,
      artifactType,
      undefined,
      "skip",
    );
    if (!singleton.note || singleton.inspection?.kind !== "managed")
      return null;
    const { note, inspection } = singleton;
    const noteRef = await withZoteroHostSlice(undefined, () =>
      canonicalItemRef(note),
    );
    const content = canonicalizeSynthesisContractJson(inspection.payload);
    if (!content) return null;
    if (content.length > maximum) {
      throw capabilityError(
        "resource_limited",
        "analysis evidence source exceeds the limit",
        {
          resource: "characters",
          limit: maximum,
          observed: content.length,
        },
      );
    }
    const block = inspection.block;
    const source = { kind: "analysis" as const, artifactType, noteRef };
    const format = "text" as const;
    const sourceVersion = canonicalLogicalNotePayloadHash({
      payloadType: block.payloadType,
      noteKind: artifactType,
      schemaVersion: block.logicalSchemaVersion || block.version,
      format: block.format,
      value: inspection.payload,
    });
    return {
      descriptor: {
        itemRef: parentRef,
        source,
        sourceVersion,
        format,
        contentLength: content.length,
      },
      content,
    };
  };
  const describeMarkdownAttachments = async (
    parent: Zotero.Item,
    issues: SynthesisHostEvidenceSourcesResult["issues"],
  ): Promise<SynthesisHostEvidenceDescriptor[]> => {
    const parentFacts = await withZoteroHostSlice(undefined, () => ({
      ref: canonicalItemRef(parent),
      libraryId: Number((parent as any).libraryID),
      parentItemId: Number((parent as any).id),
    }));
    const descriptors: SynthesisHostEvidenceDescriptor[] = [];
    let cursor: string | undefined;
    for (let pageCount = 0; pageCount < 8; pageCount += 1) {
      const page = await withZoteroHostSlice(undefined, () =>
        queryZoteroChildItemPage({
          domain: "attachments",
          libraryId: parentFacts.libraryId,
          parentItemId: parentFacts.parentItemId,
          limit: 100,
          ...(cursor ? { cursor } : {}),
        }),
      );
      const candidates = await withZoteroHostSlice(undefined, () =>
        page.items
          .filter((item) => item.isAttachment?.())
          .map((item) => {
            const filename = String(
              (item as any).getFilename?.() || item.getField?.("title") || "",
            );
            const extension = filename.split(".").at(-1)?.toLowerCase() || "";
            return markdownExtensions.has(extension)
              ? {
                  item,
                  ref: canonicalItemRef(item),
                  linkMode: canonicalAttachmentLinkMode(item),
                }
              : null;
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item)),
      );
      for (const candidate of candidates) {
        try {
          const path = await readAttachmentPathOutsideHostSlice(
            candidate.item,
            candidate.linkMode,
          );
          if (!path) {
            addEvidenceIssue(issues, "source_unavailable", "fulltext");
            continue;
          }
          const read = await readMarkdownBytes(path);
          if (read.outcome !== "available") {
            addEvidenceIssue(issues, read.outcome, "fulltext");
            continue;
          }
          const currentOwner = await withZoteroHostSlice(undefined, () => {
            const currentParent = resolveItem(parentFacts.ref);
            const currentAttachment = resolveItem(candidate.ref);
            return Boolean(
              currentParent?.isRegularItem?.() &&
              currentAttachment?.isAttachment?.() &&
              Number((currentAttachment as any).parentItemID) ===
                parentFacts.parentItemId &&
              canonicalItemState(currentParent) === "active",
            );
          });
          if (!currentOwner) {
            addEvidenceIssue(issues, "source_changed", "fulltext");
            continue;
          }
          const source = {
            kind: "fulltext" as const,
            attachmentRef: candidate.ref,
          };
          descriptors.push({
            itemRef: parentFacts.ref,
            source,
            sourceVersion: sha256SynthesisContractBytes(read.bytes),
            format: "markdown",
            contentLength: read.content.length,
          });
        } catch {
          addEvidenceIssue(issues, "source_read_failed", "fulltext");
        }
      }
      if (!page.hasMore) break;
      if (!page.nextCursor || page.nextCursor === cursor) {
        throw capabilityError(
          "execution_failed",
          "Markdown source page cursor did not advance",
          {
            phase: "read",
            recovery: "retry_same_operation",
          },
        );
      }
      cursor = page.nextCursor;
      if (pageCount === 7) {
        addEvidenceIssue(issues, "source_read_failed", "fulltext");
      }
    }
    return descriptors;
  };
  const readMarkdownSource = async (
    parentRef: ZoteroHostItemRefInput,
    attachmentRef: ZoteroHostItemRefInput,
    scope: SynthesisHostEvidenceScope,
  ): Promise<
    | {
        outcome: "available";
        descriptor: SynthesisHostEvidenceDescriptor;
        content: string;
      }
    | {
        outcome: "source_unavailable" | "source_changed" | "source_read_failed";
      }
  > => {
    const candidate = await withZoteroHostSlice(undefined, () => {
      if (parentRef.libraryId !== attachmentRef.libraryId) return null;
      const parent = resolveItem(parentRef);
      const attachment = resolveItem(attachmentRef);
      if (!parent?.isRegularItem?.() || !attachment?.isAttachment?.())
        return null;
      if (
        Number((attachment as any).parentItemID) !== Number((parent as any).id)
      )
        return null;
      if (canonicalItemState(parent) !== "active") return null;
      if (scope.itemType && String(parent.itemType) !== scope.itemType)
        return null;
      if (scope.tag && !canonicalTags(parent).includes(scope.tag)) return null;
      if (
        scope.collectionRef &&
        !canonicalCollectionRefs(parent).some(
          (ref) =>
            ref.libraryId === scope.collectionRef!.libraryId &&
            ref.key === scope.collectionRef!.key,
        )
      )
        return null;
      if (
        scope.itemRefs &&
        !scope.itemRefs.some(
          (ref) =>
            ref.libraryId === parentRef.libraryId && ref.key === parentRef.key,
        )
      )
        return null;
      const filename = String(
        (attachment as any).getFilename?.() ||
          attachment.getField?.("title") ||
          "",
      );
      const extension = filename.split(".").at(-1)?.toLowerCase() || "";
      if (!markdownExtensions.has(extension)) return null;
      return {
        attachment,
        linkMode: canonicalAttachmentLinkMode(attachment),
        parentRevision: canonicalItemVersion(parent).revision,
        attachmentRevision: canonicalItemVersion(attachment).revision,
      };
    });
    if (!candidate) return { outcome: "source_unavailable" };
    const path = await readAttachmentPathOutsideHostSlice(
      candidate.attachment,
      candidate.linkMode,
    );
    if (!path) return { outcome: "source_unavailable" };
    const read = await readMarkdownBytes(path);
    if (read.outcome !== "available") return read;
    const stillOwned = await withZoteroHostSlice(undefined, () => {
      const parent = resolveItem(parentRef);
      const attachment = resolveItem(attachmentRef);
      return Boolean(
        parent?.isRegularItem?.() &&
        attachment?.isAttachment?.() &&
        canonicalItemState(parent) === "active" &&
        Number((attachment as any).parentItemID) ===
          Number((parent as any).id) &&
        canonicalItemVersion(parent).revision === candidate.parentRevision &&
        canonicalItemVersion(attachment).revision ===
          candidate.attachmentRevision &&
        (!scope.itemType || String(parent.itemType) === scope.itemType) &&
        (!scope.tag || canonicalTags(parent).includes(scope.tag)) &&
        (!scope.collectionRef ||
          canonicalCollectionRefs(parent).some(
            (ref) =>
              ref.libraryId === scope.collectionRef!.libraryId &&
              ref.key === scope.collectionRef!.key,
          )),
      );
    });
    if (!stillOwned) return { outcome: "source_changed" };
    const source = { kind: "fulltext" as const, attachmentRef };
    return {
      outcome: "available",
      descriptor: {
        itemRef: parentRef,
        source,
        sourceVersion: sha256SynthesisContractBytes(read.bytes),
        format: "markdown",
        contentLength: read.content.length,
      },
      content: read.content,
    };
  };
  const describeEvidenceSources = async (
    item: Zotero.Item,
    sourceKinds: Set<string>,
    issues: SynthesisHostEvidenceSourcesResult["issues"],
    retrievalScan = false,
  ): Promise<SynthesisHostEvidenceDescriptor[]> => {
    const facts = await withZoteroHostSlice(undefined, () => ({
      ref: canonicalItemRef(item),
      active: item.isRegularItem?.() && canonicalItemState(item) === "active",
    }));
    if (!facts.active) return [];
    const descriptors: SynthesisHostEvidenceDescriptor[] = [];
    if (sourceKinds.has("metadata")) {
      for (const field of [
        "title",
        "abstract",
        "creator",
        "tags",
        "date",
        "publicationTitle",
      ]) {
        try {
          const descriptor = await withZoteroHostSlice(undefined, () =>
            metadataDescriptor(item, field),
          );
          if (descriptor) descriptors.push(descriptor);
        } catch {
          addEvidenceIssue(issues, "source_read_failed", "metadata");
        }
      }
    }
    if (sourceKinds.has("fulltext")) {
      descriptors.push(...(await describeMarkdownAttachments(item, issues)));
    }
    if (sourceKinds.has("analysis")) {
      for (const artifactType of artifactKinds) {
        try {
          const current = await readCanonicalAnalysis(
            facts.ref,
            artifactType,
            retrievalScan
              ? SYNTHESIS_ANALYSIS_SOURCE_MAX_UTF16
              : SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16,
          );
          if (current) descriptors.push(current.descriptor);
        } catch {
          addEvidenceIssue(issues, "source_read_failed", "analysis");
        }
      }
    }
    return descriptors;
  };
  const listEvidenceSources = async (
    request: SynthesisHostEvidenceSourcesRequest,
    // Internal callers that revalidate the whole frozen set once (Library search)
    // opt out of the per-round replay of already emitted descriptors.
    internal?: { skipRevalidate?: boolean },
  ): Promise<SynthesisHostEvidenceSourcesResult> => {
    const now = Date.now();
    for (const [token, cursor] of evidenceCursors) {
      if (cursor.expiresAt <= now) evidenceCursors.delete(token);
    }
    const limit = request.limit ?? 100;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw capabilityError(
        "invalid_request",
        "evidence source limit is invalid",
        {
          reason: "invalid_value",
          field: "limit",
        },
      );
    }
    const scope = await resolveEvidenceScope(request.scope);
    const sourceKinds = new Set(
      request.sourceKinds ?? ["metadata", "fulltext", "analysis"],
    );
    const retrievalScan = request.scanMode === "retrieval";
    const filters = {
      ...scope,
      itemRefs: scope.itemRefs
        ? [...scope.itemRefs].sort((a, b) =>
            `${a.libraryId}:${a.key}`.localeCompare(`${b.libraryId}:${b.key}`),
          )
        : undefined,
    };
    const basis = hashSynthesisContractCanonicalJson({
      scope: filters,
      sourceKinds: [...sourceKinds].sort(),
      scanMode: request.scanMode,
    });
    let state: EvidenceCatalogCursor = {
      basis,
      libraryOffset: 0,
      itemOffset: 0,
      queryCursor: "",
      pendingItemRefs: [],
      pendingItemOffset: 0,
      pendingDescriptors: [],
      fieldOffset: 0,
      emitted: [],
      rounds: 1,
      expiresAt: now + 60_000,
    };
    if (request.cursor) {
      const previous = evidenceCursors.get(request.cursor);
      evidenceCursors.delete(request.cursor);
      if (!previous || previous.expiresAt <= now || previous.basis !== basis) {
        throw capabilityError(
          "conflict",
          "evidence source catalog basis changed",
          {
            reason: "basis_mismatch",
          },
        );
      }
      state = previous;
      if (!retrievalScan && state.rounds >= 8) {
        throw capabilityError(
          "resource_limited",
          "evidence source catalog round limit reached",
          {
            resource: "pages",
            limit: 8,
            observed: state.rounds + 1,
          },
        );
      }
      // Retrieval verifies versions during ingestion and compares both complete scans.
      if (!retrievalScan && !internal?.skipRevalidate) {
        for (const descriptor of [
          ...state.emitted,
          ...state.pendingDescriptors,
        ]) {
          const current = await readEvidenceSource({
            scope,
            descriptor,
            location:
              descriptor.source.kind === "fulltext" &&
              descriptor.contentLength > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16
                ? {
                    unit: "paragraph",
                    field: null,
                    range: {
                      start: 0,
                      end: SYNTHESIS_MARKDOWN_READ_PAGE_UTF16,
                    },
                  }
                : undefined,
          });
          if (current.outcome !== "available") {
            throw capabilityError(
              "conflict",
              "evidence source catalog basis changed",
              {
                reason: "basis_mismatch",
              },
            );
          }
        }
      }
      state.expiresAt = now + 60_000;
      state.rounds += 1;
    }
    const descriptors: SynthesisHostEvidenceDescriptor[] = [];
    const sourceIssues: SynthesisHostEvidenceSourcesResult["issues"] = [];
    let itemsVisited = 0;
    while (
      sourceKinds.size > 0 &&
      descriptors.length < limit &&
      itemsVisited < 256 &&
      state.libraryOffset < scope.libraryIds.length
    ) {
      const libraryId = scope.libraryIds[state.libraryOffset];
      if (scope.collectionRef && scope.collectionRef.libraryId !== libraryId) {
        state.libraryOffset++;
        continue;
      }
      if (scope.itemRefs) {
        if (state.itemOffset >= scope.itemRefs.length) {
          state.libraryOffset++;
          state.itemOffset = 0;
          state.fieldOffset = 0;
          continue;
        }
        const ref = scope.itemRefs[state.itemOffset];
        itemsVisited += 1;
        if (ref.libraryId !== libraryId) {
          state.itemOffset++;
          state.fieldOffset = 0;
          continue;
        }
        const item = await withZoteroHostSlice(undefined, () =>
          loadEvidenceItem(ref),
        );
        const matchesScope = await withZoteroHostSlice(
          undefined,
          () =>
            item &&
            item.isRegularItem?.() &&
            canonicalItemState(item) === "active" &&
            (!scope.itemType || String(item.itemType) === scope.itemType) &&
            (!scope.tag || canonicalTags(item).includes(scope.tag)) &&
            (!scope.collectionRef ||
              canonicalCollectionRefs(item).some(
                (entry) =>
                  entry.libraryId === scope.collectionRef!.libraryId &&
                  entry.key === scope.collectionRef!.key,
              )),
        );
        if (!matchesScope) {
          state.itemOffset++;
          state.fieldOffset = 0;
          state.pendingDescriptors = [];
          continue;
        }
        if (!state.pendingDescriptors.length && state.fieldOffset === 0) {
          state.pendingDescriptors = await describeEvidenceSources(
            item!,
            sourceKinds,
            sourceIssues,
            retrievalScan,
          );
        }
        for (
          ;
          state.fieldOffset < state.pendingDescriptors.length &&
          descriptors.length < limit;
          state.fieldOffset++
        ) {
          descriptors.push(state.pendingDescriptors[state.fieldOffset]);
        }
        if (state.fieldOffset >= state.pendingDescriptors.length) {
          state.itemOffset++;
          state.fieldOffset = 0;
          state.pendingDescriptors = [];
        }
        continue;
      }
      if (state.pendingItemOffset >= state.pendingItemRefs.length) {
        const collection = scope.collectionRef
          ? await withZoteroHostSlice(undefined, () =>
              resolveCollection(scope.collectionRef!),
            )
          : null;
        const page = await withZoteroHostSlice(undefined, () =>
          queryZoteroLibraryPage(
            {
              libraryId,
              collectionId: collection
                ? Number((collection as any).id)
                : undefined,
              tag: scope.tag,
              itemType: scope.itemType,
              cursor: state.queryCursor || undefined,
              limit: 100,
            },
            { defaultLibraryId: libraryId, defaultLimit: 100, maxLimit: 100 },
          ),
        );
        state.queryCursor = page.nextCursor || "";
        state.pendingItemRefs = page.items.map((item) =>
          canonicalItemRef(item),
        );
        state.pendingItemOffset = 0;
        if (!state.pendingItemRefs.length && !page.hasMore) {
          state.libraryOffset++;
          state.queryCursor = "";
          continue;
        }
      }
      const ref = state.pendingItemRefs[state.pendingItemOffset];
      itemsVisited += 1;
      const item = await withZoteroHostSlice(undefined, () => resolveItem(ref));
      if (
        !item ||
        !item.isRegularItem?.() ||
        canonicalItemState(item) !== "active"
      ) {
        state.pendingItemOffset++;
        state.fieldOffset = 0;
        state.pendingDescriptors = [];
        continue;
      }
      if (!state.pendingDescriptors.length && state.fieldOffset === 0) {
        state.pendingDescriptors = await describeEvidenceSources(
          item,
          sourceKinds,
          sourceIssues,
          retrievalScan,
        );
      }
      for (
        ;
        state.fieldOffset < state.pendingDescriptors.length &&
        descriptors.length < limit;
        state.fieldOffset++
      ) {
        descriptors.push(state.pendingDescriptors[state.fieldOffset]);
      }
      if (state.fieldOffset >= state.pendingDescriptors.length) {
        state.pendingItemOffset++;
        state.fieldOffset = 0;
        state.pendingDescriptors = [];
        if (
          state.pendingItemOffset >= state.pendingItemRefs.length &&
          !state.queryCursor
        ) {
          state.libraryOffset++;
          state.pendingItemRefs = [];
          state.pendingItemOffset = 0;
        }
      }
    }
    if (!retrievalScan) state.emitted.push(...descriptors);
    const pendingItems = scope.itemRefs
      ? state.libraryOffset < scope.libraryIds.length
      : state.fieldOffset < state.pendingDescriptors.length ||
        state.pendingItemOffset < state.pendingItemRefs.length ||
        Boolean(state.queryCursor) ||
        state.libraryOffset < scope.libraryIds.length;
    const scanBudgetReached = itemsVisited >= 256 && pendingItems;
    if (scanBudgetReached && !retrievalScan) {
      addEvidenceIssue(sourceIssues, "scan_budget_exhausted", null);
    }
    const hasMore =
      sourceKinds.size > 0 && scope.itemRefs?.length !== 0 && pendingItems;
    let nextCursor: string | null = null;
    if (hasMore) {
      while (evidenceCursors.size >= evidenceCursorLimit) {
        const oldest = evidenceCursors.keys().next().value;
        if (oldest === undefined) break;
        evidenceCursors.delete(oldest);
      }
      const token = `evidence-catalog:${now.toString(36)}:${Math.random().toString(36).slice(2)}`;
      evidenceCursors.set(token, state);
      nextCursor = token;
    }
    return { scope, descriptors, nextCursor, hasMore, issues: sourceIssues };
  };
  const readEvidenceSource = async (
    request: SynthesisHostEvidenceReadRequest,
  ): Promise<SynthesisHostEvidenceReadResult> => {
    const { descriptor, scope } = request;
    if (
      !scope.libraryIds.includes(descriptor.itemRef.libraryId) ||
      (scope.itemRefs !== undefined &&
        !scope.itemRefs.some(
          (ref) =>
            ref.libraryId === descriptor.itemRef.libraryId &&
            ref.key === descriptor.itemRef.key,
        ))
    ) {
      return { outcome: "invalid_source" };
    }
    const eligibleParent = () =>
      withZoteroHostSlice(undefined, async () => {
        const item = await loadEvidenceItem(descriptor.itemRef);
        if (
          !item ||
          !item.isRegularItem?.() ||
          canonicalItemState(item) !== "active"
        )
          return null;
        if (scope.itemType && String(item.itemType) !== scope.itemType)
          return null;
        if (scope.tag && !canonicalTags(item).includes(scope.tag)) return null;
        if (
          scope.collectionRef &&
          !canonicalCollectionRefs(item).some(
            (ref) =>
              ref.libraryId === scope.collectionRef!.libraryId &&
              ref.key === scope.collectionRef!.key,
          )
        )
          return null;
        return item;
      });
    if (!(await eligibleParent())) return { outcome: "source_unavailable" };

    let content: string;
    let sourceVersion: string;
    let format: "text" | "markdown";
    let fullLocation: SynthesisHostEvidenceLocation;
    if (descriptor.source.kind === "metadata") {
      const metadataSource = descriptor.source;
      const current = await withZoteroHostSlice(undefined, () => {
        const item = resolveItem(descriptor.itemRef);
        if (
          !item ||
          !item.isRegularItem?.() ||
          canonicalItemState(item) !== "active"
        )
          return null;
        if (scope.itemType && String(item.itemType) !== scope.itemType)
          return null;
        if (scope.tag && !canonicalTags(item).includes(scope.tag)) return null;
        if (
          scope.collectionRef &&
          !canonicalCollectionRefs(item).some(
            (ref) =>
              ref.libraryId === scope.collectionRef!.libraryId &&
              ref.key === scope.collectionRef!.key,
          )
        )
          return null;
        const value = metadataValue(item, metadataSource.field);
        return {
          content: value,
          sourceVersion: hashSynthesisContractCanonicalJson({
            source: metadataSource,
            content: value,
          }),
        };
      });
      if (!current) return { outcome: "source_unavailable" };
      content = current.content;
      sourceVersion = current.sourceVersion;
      format = "text";
      fullLocation = {
        unit: "field",
        field: metadataSource.field,
        range: { start: 0, end: content.length },
      };
    } else if (descriptor.source.kind === "fulltext") {
      if (
        descriptor.contentLength > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16 &&
        !request.location
      ) {
        return { outcome: "source_read_failed" };
      }
      let markdown: Awaited<ReturnType<typeof readMarkdownSource>>;
      try {
        markdown = await readMarkdownSource(
          descriptor.itemRef,
          descriptor.source.attachmentRef,
          scope,
        );
      } catch {
        return { outcome: "source_read_failed" };
      }
      if (markdown.outcome !== "available") return markdown;
      content = markdown.content;
      sourceVersion = markdown.descriptor.sourceVersion;
      format = "markdown";
      fullLocation = {
        unit: "paragraph",
        field: null,
        range: { start: 0, end: content.length },
      };
    } else {
      let analysis: Awaited<ReturnType<typeof readCanonicalAnalysis>>;
      try {
        analysis = await readCanonicalAnalysis(
          descriptor.itemRef,
          descriptor.source.artifactType,
          descriptor.contentLength > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16
            ? SYNTHESIS_ANALYSIS_SOURCE_MAX_UTF16
            : SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16,
        );
      } catch {
        return { outcome: "source_read_failed" };
      }
      if (!analysis) return { outcome: "source_unavailable" };
      if (
        analysis.descriptor.source.kind !== "analysis" ||
        analysis.descriptor.source.noteRef.libraryId !==
          descriptor.source.noteRef.libraryId ||
        analysis.descriptor.source.noteRef.key !== descriptor.source.noteRef.key
      )
        return { outcome: "source_changed" };
      content = analysis.content;
      sourceVersion = analysis.descriptor.sourceVersion;
      format = "text";
      fullLocation = {
        unit: "analysis_field",
        field: "$",
        range: { start: 0, end: content.length },
      };
    }

    if (
      sourceVersion !== descriptor.sourceVersion ||
      content.length !== descriptor.contentLength ||
      format !== descriptor.format
    )
      return { outcome: "source_changed" };
    let location = request.location || fullLocation;
    if (
      (descriptor.source.kind === "fulltext" ||
        descriptor.source.kind === "analysis") &&
      content.length > SYNTHESIS_EVIDENCE_SOURCE_MAX_UTF16
    ) {
      if (!request.location) return { outcome: "source_read_failed" };
      if (
        descriptor.source.kind === "analysis" &&
        (location.unit !== "analysis_field" ||
          typeof location.field !== "string")
      )
        return { outcome: "invalid_source" };
      const { start, end } = location.range;
      if (end - start > SYNTHESIS_MARKDOWN_READ_PAGE_UTF16)
        return { outcome: "invalid_source" };
      if (
        end < content.length &&
        end > start &&
        content.charCodeAt(end - 1) >= 0xd800 &&
        content.charCodeAt(end - 1) <= 0xdbff &&
        content.charCodeAt(end) >= 0xdc00 &&
        content.charCodeAt(end) <= 0xdfff
      ) {
        location = { ...location, range: { start, end: end - 1 } };
      }
    }
    const span = validateEvidenceSourceLocation(descriptor, content, location);
    if (!span) {
      return { outcome: "invalid_source" };
    }
    if (!(await eligibleParent())) return { outcome: "source_changed" };
    return {
      outcome: "available",
      itemRef: descriptor.itemRef,
      content: content.slice(span.start, span.end),
      format,
      source: descriptor.source,
      sourceVersion,
      location,
    };
  };
  const broker: ZoteroHostCapabilityBroker = {
    acquisition: createZoteroHostAcquisition(
      options?.acquisition ??
        createNativeAcquisitionDependencies(async (ref) => {
          return withZoteroHostSlice({}, () => {
            const item = requireItem(ref);
            if (!item.isRegularItem())
              throw invalidRefError(
                "item",
                "wrong_kind",
                "Acquisition requires a regular parent item",
              );
            const url = String(item.getField("url") || "");
            return { title: String(item.getField("title") || ""), url };
          });
        }),
    ),
    context: {
      getCurrentView(): CurrentViewDto {
        return getCurrentView(selectionWindow?.());
      },
      getSelectedItems: (request, control) =>
        getSelectedItems(request, control, selectionWindow?.()),
    },
    navigation: {
      focusZotero: (control) =>
        runNavigationAdapter(() => focusZotero(control)),
      selectLibraryView: (view, control) =>
        runNavigationAdapter(() => selectLibraryView(view, control)),
      selectCollection: (ref, control) =>
        runNavigationAdapter(() => selectCollectionCanonical(ref, control)),
      selectSavedSearch: (ref, control) =>
        runNavigationAdapter(() => selectSavedSearch(ref, control)),
      revealItems: (input, control) =>
        runNavigationAdapter(() => revealItems(input, control)),
      openItem: (ref, control) =>
        runNavigationAdapter(() => openCanonicalItem(ref, control)),
      openReaderLocation: (input, control) =>
        runNavigationAdapter(() => openReaderLocation(input, control)),
    },
    library: {
      searchItems,
      listItems: listLibraryItems,
      traverseItems: traverseLibraryItems,
      listCollections: listLibraryCollections,
      listSavedSearches: listLibrarySavedSearches,
      syncSnapshot: (
        args: ZoteroHostLibrarySyncSnapshotRequest,
        scope?: ZoteroHostLibrarySnapshotCallerScope,
        control?: WorkflowCallControl,
      ) => syncLibrarySnapshot(args, scope, control),
      cancelSnapshot: cancelLibrarySnapshot,
      readinessAudit: (
        args: ZoteroHostLibraryReadinessAuditArgs,
        control?: WorkflowCallControl,
      ) => readinessAudit(args, control),
      getArtifactReadiness,
      async getItemDetail(
        ref: ZoteroHostItemRefInput,
        control: WorkflowCallControl = {},
      ) {
        throwIfWorkflowCallCanceled(control);
        const target = await withZoteroHostSlice(control, () => {
          const item = requireItem(ref);
          const kind = canonicalItemKind(item);
          return {
            item,
            kind,
            ...(kind === "attachment"
              ? { linkMode: canonicalAttachmentLinkMode(item) }
              : {}),
          };
        });
        let attachmentPath: string | undefined;
        if (target.kind === "attachment") {
          throwIfWorkflowCallCanceled(control);
          attachmentPath = await readAttachmentPathOutsideHostSlice(
            target.item,
            target.linkMode!,
          );
          throwIfWorkflowCallCanceled(control);
        }
        const detail = await withZoteroHostSlice(control, () =>
          serializeCanonicalItemDetail(target.item, attachmentPath),
        );
        throwIfWorkflowCallCanceled(control);
        return detail;
      },
      async getItemAuditState(
        ref: ZoteroHostItemRefInput,
        control: WorkflowCallControl = {},
      ) {
        throwIfWorkflowCallCanceled(control);
        const { summary, revision } = await withZoteroHostSlice(
          control,
          async () => {
            const item = requireItem(ref);
            if (canonicalItemKind(item) !== "regular") {
              throw capabilityError("invalid_request", "item is not regular", {
                reason: "invalid_type",
                field: "itemRef",
              });
            }
            const summary = canonicalRegularSummary(item);
            return { summary, revision: canonicalItemVersion(item).revision };
          },
        );
        const tags = Array.from(new Set(summary.tags)).sort(
          compareCanonicalTextCodeUnits,
        );
        const tagDigest = await sha256Hex(
          new TextEncoder().encode(JSON.stringify(tags)),
        );
        if (!tagDigest) throw canonicalReadFailure("item");
        throwIfWorkflowCallCanceled(control);
        return {
          target: {
            libraryId: summary.ref.libraryId,
            itemKey: summary.ref.key,
          },
          revision,
          tagDigest,
          tags,
        };
      },
      async getItemNotes(
        ref: ZoteroHostItemRefInput,
        page: LibraryPageRequestDto = {},
        control: WorkflowCallControl = {},
      ) {
        return getCanonicalItemNotes(ref, page, control);
      },
      async getNoteDetail(
        ref: ZoteroHostItemRefInput,
        options: NoteDetailOptionsDto,
        control: WorkflowCallControl = {},
      ) {
        return getCanonicalNoteDetail(ref, options, control);
      },
      async listNotePayloads(
        ref: ZoteroHostItemRefInput,
        page: LibraryPageRequestDto = {},
        control: WorkflowCallControl = {},
      ) {
        return listCanonicalNotePayloads(ref, page, control);
      },
      async getNotePayload(
        ref: ZoteroHostItemRefInput,
        options: NotePayloadOptionsDto,
        control: WorkflowCallControl = {},
      ) {
        return getCanonicalNotePayload(ref, options, control);
      },
      async listAnnotations(
        ref: ZoteroHostItemRefInput,
        page: LibraryPageRequestDto = {},
        control: WorkflowCallControl = {},
      ) {
        return canonicalAnnotationItems(ref, page, control);
      },
      exportPortableItems: exportCanonicalPortableItems,
      async exportAnnotations(
        ref: ZoteroHostItemRefInput,
        args: { format?: string } = {},
        control: WorkflowCallControl = {},
      ) {
        throwIfWorkflowCallCanceled(control);
        const item = await withZoteroHostSlice(control, () =>
          requireItem(ref, "item"),
        );
        const itemRef = canonicalItemRef(item);
        const annotations: ZoteroHostAnnotationDto[] = [];
        let sliceStartedAt = Date.now();
        let sliceProcessed = 0;
        let cursor: string | undefined;
        do {
          throwIfWorkflowCallCanceled(control);
          const page = await canonicalAnnotationItems(
            itemRef,
            { limit: 100, ...(cursor ? { cursor } : {}) },
            control,
          );
          for (const annotation of page.annotations) {
            throwIfWorkflowCallCanceled(control);
            const serialized = await withZoteroHostSlice(control, () => {
              const rawAnnotation = resolveItem(annotation.ref);
              const rawAttachment = resolveItem(annotation.attachmentRef);
              if (!rawAnnotation || !rawAttachment) {
                throw canonicalReadFailure("annotation");
              }
              return serializeAnnotation(rawAnnotation, rawAttachment);
            });
            throwIfWorkflowCallCanceled(control);
            annotations.push(serialized);
            sliceProcessed += 1;
            if (shouldYieldHostSlice(sliceStartedAt, sliceProcessed)) {
              await yieldToEventLoop();
              sliceStartedAt = Date.now();
              sliceProcessed = 0;
            }
          }
          cursor = page.nextCursor || undefined;
          if (!page.hasMore) break;
        } while (cursor);
        throwIfWorkflowCallCanceled(control);
        const format = trimText(args.format).toLowerCase() || "markdown";
        if (format === "json") {
          return {
            format,
            annotations,
          };
        }
        return {
          format: "markdown",
          markdown: exportAnnotationsMarkdown(annotations),
          annotations,
        };
      },
      async getItemAttachments(
        ref: ZoteroHostItemRefInput,
        page: LibraryPageRequestDto = {},
        control: WorkflowCallControl = {},
      ) {
        return getCanonicalItemAttachments(ref, page, control);
      },
    },
    metadata: {
      translateIdentifier: translateMetadataIdentifier,
    },
    bibliography: createWorkflowBibliographyOwner(),
    mutations: {
      async getOperation(request, scope) {
        return getMutationOperation({
          scope,
          operationId: request.operationId,
        }) as MutationOperationObservation;
      },
      preview: previewCanonicalMutation,
      execute: (request, scope, control) =>
        executeCanonicalMutationLifecycle(broker, request, scope, control),
    },
    statusTags: {
      getPolicy: getBuiltinStatusPolicy,
      transition: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "statusTags.transition" },
          scope,
          control,
        ) as Promise<MutationExecutionResult<StatusTagTransitionResultDto>>,
    },
    notes: {
      create: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "notes.create" },
          scope,
          control,
        ),
      updateContent: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "notes.updateContent" },
          scope,
          control,
        ),
      remove: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "notes.remove" },
          scope,
          control,
        ),
      upsertPayload: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "notes.upsertPayload" },
          scope,
          control,
        ),
    },
    managedNotes: {
      writeCustom: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "custom",
          scope,
          control,
        ) as Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>,
      writeConversation: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "conversation-note",
          scope,
          control,
        ) as Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>,
    },
    literatureArtifacts: {
      upsertDigest: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "digest",
          scope,
          control,
        ) as Promise<
          MutationExecutionResult<LiteratureArtifactUpsertResultDto>
        >,
      upsertReferences: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "references",
          scope,
          control,
        ) as Promise<
          MutationExecutionResult<LiteratureArtifactUpsertResultDto>
        >,
      upsertCitationAnalysis: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "citation-analysis",
          scope,
          control,
        ) as Promise<
          MutationExecutionResult<LiteratureArtifactUpsertResultDto>
        >,
      upsertScore: (request, scope, control) =>
        executeManagedSemanticMutation(
          broker,
          request,
          "literature-score",
          scope,
          control,
        ) as Promise<
          MutationExecutionResult<LiteratureArtifactUpsertResultDto>
        >,
    },
    attachments: {
      create: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "attachments.create" },
          scope,
          control,
        ),
      updateMetadata: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "attachments.updateMetadata" },
          scope,
          control,
        ),
      replaceFile: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "attachments.replaceFile" },
          scope,
          control,
        ),
      move: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "attachments.move" },
          scope,
          control,
        ),
      remove: (request, scope, control) =>
        executeCanonicalMutationLifecycle(
          broker,
          { ...request, operation: "attachments.remove" },
          scope,
          control,
        ),
    },
  };
  zoteroHostEvidenceSourceControls.set(broker, {
    listSources: listEvidenceSources,
    readSource: readEvidenceSource,
  });
  canonicalMutationControls.set(broker, createCanonicalMutationControl());
  registerZoteroManagedNoteLocalControl(broker, {
    isLibraryWritable: async (libraryId, control = {}) =>
      withZoteroHostSlice(control, () => {
        const libraries = (
          resolveZotero() as unknown as {
            Libraries?: { get?: (id: number) => { editable?: boolean } | null };
          }
        ).Libraries;
        const library = libraries?.get?.(libraryId);
        return Boolean(library && library.editable !== false);
      }),
    applyParentSet: (input, scope, control) =>
      executeManagedParentSetMutation(broker, input, scope, control),
    readForTransfer: async (ref, control = {}, options = {}) => {
      const partial = options.failurePolicy === "record_partial";
      const note = await withZoteroHostSlice(control, () => requireNote(ref));
      const transferFacts = await withZoteroHostSlice(control, () => ({
        ref: canonicalItemRef(note),
        title: String(note.getField?.("title") || "").trim(),
        html: String(note.getNote?.() || ""),
        tags: getTags(note),
        revision: canonicalNoteVersion(note).revision,
      }));
      const issues: ManagedNoteTransferIssue[] = [];
      const recovery: ManagedNoteTransferRecovery[] = [];
      let html = transferFacts.html;
      const attachmentCapture = await readCanonicalAttachmentsForTransfer(
        transferFacts.ref,
        control,
        options,
      );
      const attachments = attachmentCapture.attachments;
      issues.push(...attachmentCapture.issues);
      const blocks = await listMutationPayloadBlocks(note, control, undefined, {
        recoverPayloadErrors: partial,
      });

      const attachmentByKey = new Map(
        attachments.map((attachment) => [attachment.ref.key, attachment]),
      );
      const recoveryKeys = new Set<string>();
      const addRecovery = (
        block: ZoteroNotePayloadBlock,
        outcome: ManagedNoteTransferIssue["outcome"],
        errorCode: string,
      ) => {
        if (outcome === "skipped" && block.payloadType) {
          html = stripPayloadAnchorForType(html, block.payloadType);
        }
        const attachmentRef = block.attachmentKey
          ? {
              libraryId: transferFacts.ref.libraryId,
              key: block.attachmentKey,
            }
          : undefined;
        issues.push({
          code: "export_unit_failed",
          stage: "payload",
          noteRef: transferFacts.ref,
          ...(attachmentRef ? { attachmentRef } : {}),
          ...(block.payloadType ? { payloadType: block.payloadType } : {}),
          errorCode,
          outcome,
        });
        const attachment = block.attachmentKey
          ? attachmentByKey.get(block.attachmentKey)
          : undefined;
        const recoveryKey = attachmentRef
          ? `${attachmentRef.libraryId}:${attachmentRef.key}`
          : `${block.payloadType}:${block.encodedValue.slice(0, 80)}`;
        if (recoveryKeys.has(recoveryKey)) return;
        recoveryKeys.add(recoveryKey);
        if (attachment?.file.state === "available") {
          recovery.push({
            attachmentRef: attachment.ref,
            ...(block.payloadType ? { payloadType: block.payloadType } : {}),
            filename: attachment.filename || `${attachment.ref.key}.png`,
            sourcePath: attachment.file.path,
          });
        } else if (
          block.source === "html-payload-block" &&
          block.encodedValue
        ) {
          recovery.push({
            ...(block.payloadType ? { payloadType: block.payloadType } : {}),
            filename: `${block.payloadType || "payload"}.txt`,
            content: block.decodedText || block.encodedValue,
          });
        }
      };

      const blocksByType = new Map<string, ZoteroNotePayloadBlock[]>();
      for (const block of blocks) {
        const payloadType = String(block.payloadType || "").trim();
        const group = blocksByType.get(payloadType) || [];
        group.push(block);
        blocksByType.set(payloadType, group);
      }
      const validBlocks: ZoteroNotePayloadBlock[] = [];
      let invalidMain = false;
      for (const [payloadType, group] of blocksByType) {
        const main = Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
          payloadType,
        );
        const unreadable = group.filter((block) => block.errors?.length);
        const duplicateAuxiliary = !main && group.length !== 1;
        const duplicateMain = main && group.length !== 1;
        if (
          !payloadType ||
          unreadable.length ||
          duplicateAuxiliary ||
          duplicateMain
        ) {
          if (!partial) {
            if (duplicateAuxiliary || duplicateMain) {
              throw capabilityError(
                "conflict",
                "managed note payload type is duplicated",
                { reason: "ambiguous_state", kind: "note" },
              );
            }
            throw capabilityError(
              "execution_failed",
              "managed note payload could not be transferred",
              { phase: "read", recovery: "retry_same_operation" },
            );
          }
          if (!payloadType || main) invalidMain = true;
          const outcome = !payloadType || main ? "recovery_only" : "skipped";
          for (const block of group) {
            addRecovery(
              block,
              outcome,
              block.errors?.length ? "content_invalid" : "ambiguous_state",
            );
          }
          continue;
        }
        if (!main) {
          validBlocks.push(group[0]);
          continue;
        }
        try {
          classifyManagedNoteContent(transferFacts.html, group);
          validBlocks.push(group[0]);
        } catch (error) {
          if (
            !partial ||
            !(
              error instanceof ManagedNoteOwnerError &&
              [
                "invalid_artifact",
                "conflict",
                "legacy_artifact_requires_migration",
              ].includes(error.code)
            )
          ) {
            if (error instanceof ManagedNoteOwnerError)
              mapManagedOwnerError(error);
            throw error;
          }
          invalidMain = true;
          for (const block of group) {
            addRecovery(block, "recovery_only", error.code);
          }
        }
      }

      const payloads: NotePayloadValueDto[] = [];
      let classified: ReturnType<typeof classifyManagedNoteContent>;
      try {
        classified = classifyManagedNoteContent(
          transferFacts.html,
          validBlocks,
        );
      } catch (error) {
        if (!partial) {
          if (error instanceof ManagedNoteOwnerError)
            mapManagedOwnerError(error);
          throw error;
        }
        invalidMain = true;
        const mainBlocks = validBlocks.filter((block) =>
          Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(block.payloadType),
        );
        for (const block of mainBlocks) {
          addRecovery(block, "recovery_only", "conflict");
        }
        if (!mainBlocks.length) {
          issues.push({
            code: "export_unit_failed",
            stage: "payload",
            noteRef: transferFacts.ref,
            errorCode:
              error instanceof ManagedNoteOwnerError
                ? error.code
                : "invalid_artifact",
            outcome: "recovery_only",
          });
        }
        classified = {
          kind: "ordinary",
          title: transferFacts.title,
        };
      }
      if (
        partial &&
        !invalidMain &&
        !validBlocks.some((block) =>
          Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(block.payloadType),
        ) &&
        managedNoteKindHint(transferFacts.html)
      ) {
        invalidMain = true;
        issues.push({
          code: "export_unit_failed",
          stage: "payload",
          noteRef: transferFacts.ref,
          errorCode: "missing_payload",
          outcome: "recovery_only",
        });
      }
      for (const block of validBlocks) {
        const summary = await withZoteroHostSlice(control, () =>
          canonicalTransferPayloadSummary(block, note, validBlocks),
        );
        if (summary.state !== "available") {
          if (!partial) {
            throw capabilityError(
              "execution_failed",
              "managed note payload could not be transferred",
              { phase: "read", recovery: "retry_same_operation" },
            );
          }
          if (
            Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
              block.payloadType,
            )
          ) {
            invalidMain = true;
          }
          addRecovery(
            block,
            Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
              block.payloadType,
            )
              ? "recovery_only"
              : "skipped",
            "binding_invalid",
          );
          continue;
        }
        try {
          const value = transferPayloadValueFromBlock(block);
          assertJsonValue(value, "note payload");
          payloads.push({ summary, value });
        } catch (error) {
          if (!partial) {
            if (error instanceof ManagedNoteOwnerError)
              mapManagedOwnerError(error);
            throw capabilityError(
              "execution_failed",
              "managed note payload could not be decoded",
              { phase: "read", recovery: "retry_same_operation" },
              error instanceof Error ? true : false,
            );
          }
          if (
            Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
              block.payloadType,
            )
          ) {
            invalidMain = true;
          }
          addRecovery(
            block,
            Object.values(MANAGED_NOTE_PAYLOAD_TYPES).includes(
              block.payloadType,
            )
              ? "recovery_only"
              : "skipped",
            "content_invalid",
          );
          continue;
        }
        if (
          block.attachmentKey &&
          (block.anchorStatus === "missing" || block.anchorStatus === "stale")
        ) {
          html = appendPayloadAnchor(
            html,
            block.payloadType,
            block.attachmentKey,
          );
          issues.push({
            code: "payload_anchor_recovered",
            stage: "payload",
            noteRef: transferFacts.ref,
            attachmentRef: {
              libraryId: transferFacts.ref.libraryId,
              key: block.attachmentKey,
            },
            payloadType: block.payloadType,
            outcome: "recovered",
          });
        }
      }
      const finalRevision = await withZoteroHostSlice(
        control,
        () => canonicalNoteVersion(note).revision,
      );
      if (finalRevision !== transferFacts.revision) {
        throw capabilityError(
          "conflict",
          "managed note changed while it was being transferred",
          { reason: "revision_mismatch", kind: "note" },
          true,
        );
      }
      const detail =
        invalidMain || classified.kind === "ordinary"
          ? {
              kind: "ordinary" as const,
              ref: transferFacts.ref,
              revision: transferFacts.revision,
            }
          : (() => {
              const rawMain = validBlocks.find(
                (block) =>
                  block.payloadType ===
                  MANAGED_NOTE_PAYLOAD_TYPES[classified.noteKind],
              );
              const provenance = managedNoteTransferProvenance(
                classified.noteKind,
                transferFacts.html,
                (rawMain?.payload as JsonValue) ?? classified.payload,
                transferFacts.ref.libraryId,
              );
              const publicPayload =
                classified.noteKind === "citation-analysis" &&
                classified.payload &&
                typeof classified.payload === "object" &&
                !Array.isArray(classified.payload)
                  ? (() => {
                      const {
                        referencesBasis: _referencesBasis,
                        ...canonical
                      } = classified.payload as Record<string, JsonValue>;
                      return canonical;
                    })()
                  : classified.payload;
              return {
                kind: "managed" as const,
                ref: transferFacts.ref,
                revision: transferFacts.revision,
                noteKind: classified.noteKind,
                payload: publicPayload,
                ...(provenance ? { provenance } : {}),
              };
            })();
      if (invalidMain) {
        for (const attachment of attachments) {
          if (attachment.file.state !== "available") continue;
          const recoveryKey = `${attachment.ref.libraryId}:${attachment.ref.key}`;
          if (recoveryKeys.has(recoveryKey)) continue;
          recoveryKeys.add(recoveryKey);
          recovery.push({
            attachmentRef: attachment.ref,
            filename: attachment.filename || `${attachment.ref.key}.bin`,
            sourcePath: attachment.file.path,
          });
        }
      }
      return {
        detail,
        html: invalidMain ? transferFacts.html : html,
        payloads,
        tags: transferFacts.tags,
        attachments,
        ...(issues.length ? { issues } : {}),
        ...(recovery.length ? { recovery } : {}),
        ...(invalidMain ? { recoveryOnly: true as const } : {}),
      };
    },
    readAttachmentsForTransfer: (ref, control = {}, options = {}) =>
      readCanonicalAttachmentsForTransfer(ref, control, options),
    readNoteRefsForTransfer: (ref, control = {}) =>
      readCanonicalNoteRefsForTransfer(ref, control),
    readLegacyForMigration: async (ref, control = {}) => {
      const note = await withZoteroHostSlice(control, () => requireNote(ref));
      return readLegacyManagedNoteForMigration(note, {
        runNativeSlice: (run) => withZoteroHostSlice(control, run),
        checkCanceled: () => throwIfWorkflowCallCanceled(control),
        readRevision: () => canonicalNoteVersion(note).revision,
      });
    },
  });
  return broker;
}

let defaultZoteroHostCapabilityBroker: ZoteroHostCapabilityBroker | undefined;

export function resolveZoteroHostCapabilityBroker(): ZoteroHostCapabilityBroker {
  return (defaultZoteroHostCapabilityBroker ??=
    createZoteroHostCapabilityBroker());
}

export function configureZoteroHostMutationRuntimeForTests(
  configuration: Parameters<
    typeof configureMutationAuthorityRuntimeForTests
  >[0] & {
    maxPreviewTargets?: number;
  },
) {
  const { maxPreviewTargets, ...authorityConfiguration } = configuration;
  configureMutationAuthorityRuntimeForTests(authorityConfiguration);
  if (maxPreviewTargets !== undefined) {
    mutationPreviewTargetLimit = Math.max(1, Math.floor(maxPreviewTargets));
  }
}

export function resetZoteroHostMutationRuntimeForTests() {
  resetMutationAuthorityRuntimeForTests();
  mutationPreviewTargetLimit = 10_000;
}
function throwIfWorkflowCallCanceled(control: WorkflowCallControl = {}) {
  if (control.signal?.aborted) {
    throw capabilityError("canceled", "workflow call was canceled", {
      reason: "caller_signal",
    });
  }
}

type HostSliceWaiter<T> = {
  control: WorkflowCallControl;
  run: () => Promise<T> | T;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (error: unknown) => void;
  queued: boolean;
  started: boolean;
  settled: boolean;
  canceled: boolean;
  abort?: () => void;
};

const hostSliceQueue: Array<HostSliceWaiter<unknown>> = [];
let hostSliceActive = false;

function pumpHostSlices() {
  if (hostSliceActive) return;
  let waiter = hostSliceQueue.shift();
  while (waiter && !waiter.queued) waiter = hostSliceQueue.shift();
  if (!waiter) return;
  waiter.queued = false;
  waiter.started = true;
  hostSliceActive = true;
  Promise.resolve()
    .then(() => {
      if (waiter.canceled || waiter.control.signal?.aborted) {
        throw capabilityError("canceled", "workflow call was canceled", {
          reason: "caller_signal",
        });
      }
      return waiter.run();
    })
    .then(
      (value) => {
        if (waiter.canceled || waiter.control.signal?.aborted) {
          waiter.reject(
            capabilityError("canceled", "workflow call was canceled", {
              reason: "caller_signal",
            }),
          );
        } else {
          waiter.resolve(value);
        }
      },
      (error) => {
        if (waiter.canceled || waiter.control.signal?.aborted) {
          waiter.reject(
            capabilityError("canceled", "workflow call was canceled", {
              reason: "caller_signal",
            }),
          );
        } else {
          waiter.reject(error);
        }
      },
    )
    .finally(() => {
      waiter.settled = true;
      if (waiter.abort) {
        waiter.control.signal?.removeEventListener("abort", waiter.abort);
      }
      hostSliceActive = false;
      pumpHostSlices();
    });
}

function withZoteroHostSlice<T>(
  control: WorkflowCallControl = {},
  run: () => Promise<T> | T,
): Promise<T> {
  throwIfWorkflowCallCanceled(control);
  return new Promise<T>((resolve, reject) => {
    const waiter: HostSliceWaiter<T> = {
      control,
      run,
      resolve,
      reject,
      queued: true,
      started: false,
      settled: false,
      canceled: false,
    };
    const abort = () => {
      if (waiter.settled) return;
      waiter.canceled = true;
      if (!waiter.started) {
        waiter.queued = false;
        const index = hostSliceQueue.indexOf(
          waiter as unknown as HostSliceWaiter<unknown>,
        );
        if (index >= 0) hostSliceQueue.splice(index, 1);
        waiter.settled = true;
        reject(
          capabilityError("canceled", "workflow call was canceled", {
            reason: "caller_signal",
          }),
        );
        pumpHostSlices();
      }
    };
    waiter.abort = abort;
    control.signal?.addEventListener("abort", abort, { once: true });
    hostSliceQueue.push(waiter as unknown as HostSliceWaiter<unknown>);
    pumpHostSlices();
  });
}

export function resetZoteroHostSliceGateForTests() {
  while (hostSliceQueue.length) {
    const waiter = hostSliceQueue.shift();
    if (!waiter) break;
    waiter.queued = false;
    waiter.canceled = true;
    waiter.settled = true;
    if (waiter.abort) {
      waiter.control.signal?.removeEventListener("abort", waiter.abort);
    }
    waiter.reject(
      capabilityError("canceled", "host slice gate was reset", {
        reason: "caller_signal",
      }),
    );
  }
}

function shouldYieldHostSlice(startedAt: number, processed: number) {
  return processed >= 100 || Date.now() - startedAt >= 50;
}

async function mapZoteroHostTargets<T, R>(
  targets: readonly T[],
  control: WorkflowCallControl,
  project: (target: T) => R | Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let startedAt = Date.now();
  let processed = 0;
  for (const target of targets) {
    results.push(await withZoteroHostSlice(control, () => project(target)));
    processed += 1;
    if (shouldYieldHostSlice(startedAt, processed)) {
      await yieldToEventLoop();
      throwIfWorkflowCallCanceled(control);
      startedAt = Date.now();
      processed = 0;
    }
  }
  return results;
}

async function getCanonicalItemNotes(
  ref: ZoteroHostItemRefInput,
  page: LibraryPageRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListItemNotesPageDto> {
  throwIfWorkflowCallCanceled(control);
  const item = await withZoteroHostSlice(control, () =>
    requireItem(ref, "item"),
  );
  const itemKind = await withZoteroHostSlice(control, () =>
    canonicalItemKind(item),
  );
  if (itemKind !== "regular") {
    throw invalidRefError("item", "wrong_kind", "notes require a regular item");
  }
  let sourcePage;
  try {
    sourcePage = await withZoteroHostSlice(control, () =>
      queryZoteroChildItemPage({
        domain: "notes",
        libraryId: normalizeLibraryId((item as any).libraryID),
        parentItemId: parsePositiveInteger((item as any).id),
        limit: page.limit,
        cursor: page.cursor,
      }),
    );
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("note");
  }
  const notes = await mapZoteroHostTargets(
    sourcePage.items,
    control,
    (note) => {
      if (!note.isNote?.()) throw canonicalReadFailure("note");
      return canonicalNoteSummaryDto(note);
    },
  );
  throwIfWorkflowCallCanceled(control);
  return {
    notes,
    limit: sourcePage.limit,
    total: sourcePage.total,
    returned: notes.length,
    hasMore: sourcePage.hasMore,
    nextCursor: sourcePage.nextCursor,
  };
}

async function getCanonicalNoteDetail(
  ref: ZoteroHostItemRefInput,
  options: NoteDetailOptionsDto,
  control: WorkflowCallControl = {},
): Promise<NoteDetailResultDto> {
  throwIfWorkflowCallCanceled(control);
  if (options?.format !== "html" && options?.format !== "text") {
    throw capabilityError("invalid_request", "note format is required", {
      reason: "invalid_value",
      field: "format",
    });
  }
  const note = await withZoteroHostSlice(control, () => requireNote(ref));
  let detail: NoteDetailResultDto;
  try {
    detail = await readManagedNoteDetail(note, options, {
      runNativeSlice: (run) => withZoteroHostSlice(control, run),
      checkCanceled: () => throwIfWorkflowCallCanceled(control),
      readRevision: () => canonicalNoteVersion(note).revision,
    });
  } catch (error) {
    if (error instanceof ManagedNoteOwnerError) {
      const supported = new Set([
        "invalid_request",
        "invalid_ref",
        "not_found",
        "resource_limited",
        "conflict",
        "unavailable",
        "execution_failed",
        "invalid_artifact",
        "legacy_artifact_requires_migration",
      ]);
      const code = supported.has(error.code) ? error.code : "execution_failed";
      if (
        code === "invalid_artifact" ||
        code === "legacy_artifact_requires_migration"
      ) {
        throw new ZoteroManagedArtifactDiagnostic(
          code as ManagedArtifactDiagnosticCode,
          error.message,
          error.details,
          error.retryable,
        );
      }
      throw capabilityError(
        code as ZoteroHostCapabilityErrorCode,
        error.message,
        error.details as WorkflowHostErrorDetailsByCode[WorkflowHostErrorCode],
        error.retryable,
      );
    }
    if (error instanceof ZoteroNotePayloadResourceLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "bytes",
        limit: error.limit,
      });
    }
    throw error;
  }
  throwIfWorkflowCallCanceled(control);
  return enrichManagedNoteDetail(detail, control);
}

async function enrichManagedNoteDetail(
  detail: NoteDetailResultDto,
  control: WorkflowCallControl,
): Promise<NoteDetailResultDto> {
  if (detail.kind !== "managed" || detail.noteKind !== "citation-analysis") {
    return detail;
  }
  if (!detail.parentRef) {
    return finalizeManagedNoteDetail({ ...detail, health: { state: "stale" } });
  }
  let references: Awaited<ReturnType<typeof managedSingleton>>;
  try {
    references = await managedSingleton(
      detail.parentRef,
      "references",
      control,
      "skip",
    );
  } catch (error) {
    // A damaged, legacy, or ambiguous References dependency makes Citation
    // health unavailable, but does not invalidate the Citation payload that
    // was read successfully. Infrastructure/read failures still propagate.
    if (!isCitationReferenceDependencyFailure(error)) throw error;
    return finalizeManagedNoteDetail({ ...detail, health: { state: "stale" } });
  }
  if (
    !references.inspection ||
    references.inspection.kind !== "managed" ||
    references.inspection.noteKind !== "references"
  ) {
    return finalizeManagedNoteDetail({ ...detail, health: { state: "stale" } });
  }
  const health = deriveCitationHealth(
    detail.provenance?.referencesBasis,
    references.inspection.payload,
  );
  let markdown: string | undefined;
  try {
    markdown = renderCitationAnalysisMarkdown({
      citation: detail.payload,
      references: references.inspection.payload,
    });
  } catch {
    // Keep the semantic detail and explicit basis health even if the derived
    // renderer cannot project the current report. Export/readiness callers
    // must classify health from the basis, never from renderer success.
  }
  const enriched = {
    ...detail,
    health,
    derived: {
      ...detail.derived,
      ...(markdown !== undefined ? { markdown } : {}),
    },
  } satisfies ManagedNoteDetailDto;
  assertWorkflowHostStrictJsonValue(enriched as unknown as JsonValue);
  try {
    return finalizeManagedNoteDetail(enriched);
  } catch (error) {
    if (error instanceof ManagedNoteOwnerError) mapManagedOwnerError(error);
    throw error;
  }
}

function isCitationReferenceDependencyFailure(error: unknown) {
  if (error instanceof ManagedNoteOwnerError) {
    if (error.code === "legacy_artifact_requires_migration") return true;
    const noteKind = String(
      error.details.noteKind || error.details.managedType || "",
    );
    if (error.code === "invalid_artifact") return noteKind === "references";
    return (
      error.code === "conflict" &&
      error.details.reason === "ambiguous_state" &&
      (!noteKind || noteKind === "references")
    );
  }
  if (error instanceof ZoteroHostCapabilityError && error.code === "conflict") {
    const details = error.details as WorkflowHostErrorDetailsByCode["conflict"];
    return details.reason === "ambiguous_state" && details.kind === "note";
  }
  return false;
}

function canonicalPayloadSummary(
  block: ZoteroNotePayloadBlock,
  note: Zotero.Item,
): NotePayloadSummaryDto {
  const issues: NotePayloadSummaryDto["issues"] = [];
  if (block.errors?.length) {
    issues.push({ code: "content_invalid", retryable: false });
  }
  const attachment = block.attachmentKey
    ? resolveZotero().Items.getByLibraryAndKey(
        canonicalItemRef(note).libraryId,
        block.attachmentKey,
      )
    : null;
  if (block.attachmentKey && !attachment) {
    issues.push({ code: "attachment_missing", retryable: false });
  }
  if (
    attachment &&
    (block.anchorStatus === "stale" || block.anchorStatus === "missing")
  ) {
    issues.push({ code: "anchor_stale", retryable: true });
  }
  const state: NotePayloadSummaryDto["state"] = issues.some(
    (issue) => issue.code === "attachment_missing",
  )
    ? "missing"
    : issues.some((issue) => issue.code === "anchor_stale")
      ? "stale"
      : issues.length
        ? "invalid"
        : "available";
  const attachmentRef = block.attachmentKey
    ? {
        libraryId: canonicalItemRef(note).libraryId,
        key: block.attachmentKey,
      }
    : null;
  if (attachmentRef) assertPortableRef(attachmentRef, "item");
  return {
    payloadType: block.payloadType,
    noteKind: block.noteKind,
    version: block.version,
    format: block.format,
    encoding: block.encoding,
    estimatedBytes: Math.max(0, Number(block.estimatedSize) || 0),
    source: attachmentRef
      ? { kind: "embedded_attachment", attachmentRef }
      : { kind: "inline" },
    state,
    issues,
  };
}

async function listCanonicalNotePayloads(
  ref: ZoteroHostItemRefInput,
  page: LibraryPageRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListNotePayloadsPageDto> {
  throwIfWorkflowCallCanceled(control);
  const note = await withZoteroHostSlice(control, () => requireNote(ref));
  let sourcePage;
  try {
    sourcePage = await listNotePayloadBlocksForItemPage(
      note,
      {
        limit: page.limit,
        cursor: page.cursor,
      },
      {
        runNativeSlice: (run) => withZoteroHostSlice(control, run),
        checkCanceled: () => throwIfWorkflowCallCanceled(control),
      },
    );
  } catch (error) {
    if (error instanceof ZoteroNotePayloadResourceLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "bytes",
        limit: error.limit,
      });
    }
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroNotePayloadCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroNotePayloadPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("note");
  }
  const payloads = await mapZoteroHostTargets(
    sourcePage.blocks,
    control,
    (block) => canonicalPayloadSummary(block, note),
  );
  throwIfWorkflowCallCanceled(control);
  const limit =
    page.limit === undefined || page.limit === null ? 25 : Number(page.limit);
  return {
    payloads,
    limit,
    scanned: sourcePage.scanned,
    total: null,
    returned: payloads.length,
    hasMore: sourcePage.hasMore,
    nextCursor: sourcePage.nextCursor,
  };
}

async function getCanonicalNotePayload(
  ref: ZoteroHostItemRefInput,
  options: NotePayloadOptionsDto,
  control: WorkflowCallControl = {},
): Promise<NotePayloadValueDto> {
  throwIfWorkflowCallCanceled(control);
  const payloadType = String(options?.payloadType || "").trim();
  if (!payloadType) {
    throw capabilityError("invalid_request", "payload type is required", {
      reason: "missing_field",
      field: "payloadType",
    });
  }
  const note = await withZoteroHostSlice(control, () => requireNote(ref));
  const blocks: ZoteroNotePayloadBlock[] = [];
  let cursor: string | undefined;
  for (;;) {
    throwIfWorkflowCallCanceled(control);
    let sourcePage;
    try {
      sourcePage = await listNotePayloadBlocksForItemPage(
        note,
        {
          limit: 100,
          ...(cursor ? { cursor } : {}),
        },
        {
          runNativeSlice: (run) => withZoteroHostSlice(control, run),
          checkCanceled: () => throwIfWorkflowCallCanceled(control),
        },
      );
    } catch (error) {
      if (error instanceof ZoteroNotePayloadResourceLimitError) {
        throw capabilityError("resource_limited", error.message, {
          resource: "bytes",
          limit: error.limit,
        });
      }
      if (error instanceof ZoteroLibraryCursorError) {
        throw capabilityError("invalid_request", error.message, {
          reason: "invalid_value",
          field: "cursor",
        });
      }
      if (error instanceof ZoteroNotePayloadCursorError) {
        throw capabilityError("invalid_request", error.message, {
          reason: "invalid_value",
          field: "cursor",
        });
      }
      if (error instanceof ZoteroNotePayloadPageLimitError) {
        throw capabilityError("resource_limited", error.message, {
          resource: "items",
          limit: error.limit,
          observed: Number.isFinite(error.observed)
            ? error.observed
            : undefined,
        });
      }
      if (error instanceof ZoteroHostCapabilityError) throw error;
      throw canonicalReadFailure("note");
    }
    blocks.push(
      ...sourcePage.blocks.filter((block) => block.payloadType === payloadType),
    );
    throwIfWorkflowCallCanceled(control);
    if (!sourcePage.hasMore) break;
    if (!sourcePage.nextCursor) throw canonicalReadFailure("note");
    cursor = sourcePage.nextCursor;
  }
  if (blocks.length === 0) throw notFoundError("note", ref);
  if (blocks.length > 1) {
    throw capabilityError("conflict", "note payload is ambiguous", {
      reason: "ambiguous_state",
      kind: "note",
    });
  }
  const block = blocks[0];
  const summary = await withZoteroHostSlice(control, () =>
    canonicalPayloadSummary(block, note),
  );
  if (summary.state !== "available") {
    throw capabilityError(
      "execution_failed",
      "note payload is unavailable",
      {
        phase: "read",
        recovery:
          summary.state === "stale" ? "retry_same_operation" : "manual_repair",
      },
      summary.state === "stale",
    );
  }
  let content: string;
  try {
    content = getPayloadContent(block);
  } catch {
    throw canonicalReadFailure("note");
  }
  if (new TextEncoder().encode(content).byteLength > NOTE_PAYLOAD_MAX_BYTES) {
    throw capabilityError(
      "resource_limited",
      "note payload exceeds the limit",
      {
        resource: "bytes",
        limit: NOTE_PAYLOAD_MAX_BYTES,
      },
    );
  }
  let value: JsonValue;
  try {
    value =
      block.format === "json"
        ? ((block.payload ?? JSON.parse(content)) as JsonValue)
        : block.format === "markdown"
          ? block.markdown || content
          : content;
    assertJsonValue(value, "note payload");
  } catch {
    throw canonicalReadFailure("note");
  }
  throwIfWorkflowCallCanceled(control);
  return { summary, value };
}

async function getCanonicalItemAttachments(
  ref: ZoteroHostItemRefInput,
  page: LibraryPageRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListItemAttachmentsPageDto> {
  throwIfWorkflowCallCanceled(control);
  const item = await withZoteroHostSlice(control, () =>
    requireItem(ref, "item"),
  );
  const itemKind = await withZoteroHostSlice(control, () =>
    canonicalItemKind(item),
  );
  if (itemKind !== "regular" && itemKind !== "note") {
    throw invalidRefError(
      "item",
      "wrong_kind",
      "attachments require a regular item or note",
    );
  }
  let sourcePage;
  try {
    sourcePage = await withZoteroHostSlice(control, () =>
      queryZoteroChildItemPage({
        domain: "attachments",
        libraryId: normalizeLibraryId((item as any).libraryID),
        parentItemId: parsePositiveInteger((item as any).id),
        limit: page.limit,
        cursor: page.cursor,
      }),
    );
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("attachment");
  }
  const attachments = await mapZoteroHostTargets(
    sourcePage.items,
    control,
    (attachment) => {
      if (!attachment || !attachment.isAttachment?.()) {
        throw canonicalReadFailure("attachment");
      }
      return {
        item: attachment,
        linkMode: canonicalAttachmentLinkMode(attachment),
      };
    },
  );
  const paths: string[] = [];
  for (const attachment of attachments) {
    throwIfWorkflowCallCanceled(control);
    paths.push(
      await readAttachmentPathOutsideHostSlice(
        attachment.item,
        attachment.linkMode,
      ),
    );
  }
  const result = await mapZoteroHostTargets(
    [...attachments.entries()],
    control,
    ([index, attachment]) =>
      canonicalAttachmentDetail(attachment.item, paths[index]),
  );
  throwIfWorkflowCallCanceled(control);
  return {
    attachments: result,
    limit: sourcePage.limit,
    total: sourcePage.total,
    returned: result.length,
    hasMore: sourcePage.hasMore,
    nextCursor: sourcePage.nextCursor,
  };
}

async function canonicalAnnotationItems(
  ref: ZoteroHostItemRefInput,
  page: LibraryPageRequestDto = {},
  control: WorkflowCallControl = {},
): Promise<LibraryListAnnotationsPageDto> {
  throwIfWorkflowCallCanceled(control);
  const item = await withZoteroHostSlice(control, () =>
    requireItem(ref, "item"),
  );
  const itemKind = await withZoteroHostSlice(control, () =>
    canonicalItemKind(item),
  );
  if (itemKind !== "regular" && itemKind !== "attachment") {
    throw invalidRefError(
      "item",
      "wrong_kind",
      "annotation listing requires a regular item or attachment",
    );
  }
  let sourcePage;
  try {
    sourcePage = await withZoteroHostSlice(control, () =>
      queryZoteroAnnotationPage({
        libraryId: normalizeLibraryId((item as any).libraryID),
        parentItemId: parsePositiveInteger((item as any).id),
        parentKind: itemKind,
        limit: page.limit,
        cursor: page.cursor,
      }),
    );
  } catch (error) {
    if (error instanceof ZoteroLibraryPageLimitError) {
      throw capabilityError("resource_limited", error.message, {
        resource: "items",
        limit: error.limit,
        observed: Number.isFinite(error.observed) ? error.observed : undefined,
      });
    }
    if (error instanceof ZoteroLibraryCursorError) {
      throw capabilityError("invalid_request", error.message, {
        reason: "invalid_value",
        field: "cursor",
      });
    }
    if (error instanceof ZoteroHostCapabilityError) throw error;
    throw canonicalReadFailure("annotation");
  }
  const result = await mapZoteroHostTargets(
    sourcePage.items,
    control,
    (annotation) => {
      if (
        !isRawZoteroItem(annotation) ||
        canonicalItemKind(annotation) !== "annotation"
      ) {
        throw canonicalReadFailure("annotation");
      }
      return canonicalAnnotationDetail(annotation);
    },
  );
  throwIfWorkflowCallCanceled(control);
  return {
    annotations: result,
    limit: sourcePage.limit,
    total: sourcePage.total,
    returned: result.length,
    hasMore: sourcePage.hasMore,
    nextCursor: sourcePage.nextCursor,
  };
}

async function exportCanonicalPortableItems(
  refs: ZoteroHostItemRefInput[],
  control: WorkflowCallControl = {},
): Promise<PortableRegularItemDto[]> {
  throwIfWorkflowCallCanceled(control);
  if (!Array.isArray(refs) || refs.length > 10_000) {
    throw capabilityError(
      "resource_limited",
      "portable export exceeds the limit",
      {
        resource: "items",
        limit: 10_000,
        observed: Array.isArray(refs) ? refs.length : undefined,
      },
    );
  }
  const result: PortableRegularItemDto[] = [];
  let sliceStartedAt = Date.now();
  let sliceProcessed = 0;
  for (const ref of refs) {
    throwIfWorkflowCallCanceled(control);
    const portable = await withZoteroHostSlice(control, () => {
      const item = requireItem(ref);
      if (canonicalItemKind(item) !== "regular") {
        throw invalidRefError(
          "item",
          "wrong_kind",
          "portable export requires regular items",
        );
      }
      const summary = canonicalRegularSummary(item);
      return {
        schema: "zotero-agents.portable-regular-item.v1" as const,
        itemType: summary.itemType,
        fields: canonicalRegularFields(item),
        creators: summary.creators,
        tags: summary.tags,
      };
    });
    throwIfWorkflowCallCanceled(control);
    result.push(portable);
    sliceProcessed += 1;
    if (shouldYieldHostSlice(sliceStartedAt, sliceProcessed)) {
      await yieldToEventLoop();
      sliceStartedAt = Date.now();
      sliceProcessed = 0;
    }
  }
  const bytes = new TextEncoder().encode(JSON.stringify(result)).byteLength;
  if (bytes > 64 * 1024 * 1024) {
    throw capabilityError(
      "resource_limited",
      "portable export exceeds the limit",
      {
        resource: "bytes",
        limit: 64 * 1024 * 1024,
        observed: bytes,
      },
    );
  }
  throwIfWorkflowCallCanceled(control);
  return result;
}
