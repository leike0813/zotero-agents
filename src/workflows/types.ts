import type { CancellationSignal } from "../utils/wait";
import type {
  CitationAnalysisArtifact,
  SourceReferenceArtifact,
} from "../../packages/synthesis-contracts/src/sourceReferenceArtifact";
import type { LiteratureScoreArtifact } from "../../packages/synthesis-contracts/src/literatureArtifacts";
import type {
  SynthesisEvidenceLocation,
  SynthesisEvidenceSource,
  SynthesisLibrarySearchScope,
  SynthesisSearchRequest,
  SynthesisSearchResult,
  SynthesisSearchSourceKind,
} from "../../packages/synthesis-contracts/src/search";

export type { CancellationSignal } from "../utils/wait";

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

export type ResourceRef = Readonly<{
  kind: "workflow_resource";
  id: string;
}>;

export type StableIssueDto =
  | ExportIssueDto
  | Readonly<{
      code: "attachment_file_missing";
      attachmentRef: PortableItemRef;
    }>
  | Readonly<{
      code: "attachment_file_unreadable";
      attachmentRef: PortableItemRef;
    }>
  | Readonly<{
      code: "attachment_file_permission_denied";
      attachmentRef: PortableItemRef;
    }>
  | Readonly<{
      code: "bibliography_format_fallback";
      requested: BibliographyFormatRef[];
      used: BibliographyFormatRef;
    }>
  | Readonly<{
      code: "bibliography_renderer_warning";
      itemRef: PortableItemRef | null;
    }>;

export type PortableItemRef = Readonly<{
  libraryId: number;
  key: string;
}>;

export type ExportIssueDto = Readonly<{
  code: "export_unit_failed" | "payload_anchor_recovered";
  stage: "paper" | "note" | "payload" | "image" | "attachment";
  paperRef: PortableItemRef;
  noteRef?: PortableItemRef;
  attachmentRef?: PortableItemRef;
  payloadType?: string;
  errorCode?: string;
  outcome: "recovered" | "skipped" | "recovery_only";
}>;

export type ExportRecoveryDto = {
  paperRef: PortableItemRef;
  noteRef?: PortableItemRef;
  attachmentRef?: PortableItemRef;
  payloadType?: string;
  filename: string;
  content?: string;
  resourceRef?: ResourceRef;
};

export type PortableCollectionRef = Readonly<{
  libraryId: number;
  key: string;
}>;

export type PortableSavedSearchRef = Readonly<{
  libraryId: number;
  key: string;
}>;

export type NavigationLibraryViewRef = Readonly<{
  view:
    | "library"
    | "trash"
    | "duplicates"
    | "unfiled"
    | "retracted"
    | "publications";
  libraryId: number;
}>;

export type ReaderLocation =
  | Readonly<{ kind: "page"; attachment: PortableItemRef; pageIndex: number }>
  | Readonly<{ kind: "annotation"; annotation: PortableItemRef }>
  | Readonly<{ kind: "epub"; attachment: PortableItemRef; cfi: string }>;

export type NavigationResult =
  | Readonly<{ outcome: "focus_dispatched" }>
  | Readonly<{
      outcome: "selected";
      target:
        | NavigationLibraryViewRef
        | PortableCollectionRef
        | PortableSavedSearchRef;
    }>
  | Readonly<{ outcome: "revealed"; targets: PortableItemRef[] }>
  | Readonly<{ outcome: "dispatched"; target: PortableItemRef }>
  | Readonly<{
      outcome: "reader_location_dispatched";
      target: PortableItemRef;
      location: ReaderLocation;
    }>;

export type AddonIdentityDto = {
  readonly addonName: string;
  readonly addonRef: string;
  readonly addonVersion: string;
};

export type WorkflowEnvironmentInfo = {
  readonly zoteroVersion: string;
  readonly platform: "win32" | "darwin" | "linux" | "unknown";
  readonly locale: string;
};

export type PreparedNoteImageRef = {
  readonly kind: "prepared_note_image";
  readonly id: string;
};

export type PrepareNoteImageRequestDto = {
  readonly source:
    | Readonly<{ kind: "file"; path: string }>
    | Readonly<{ kind: "resource"; resourceRef: ResourceRef }>
    | Readonly<{ kind: "base64"; data: string; mimeType?: string }>;
  readonly options?: Readonly<{
    maxLongEdge?: number;
    targetBytes?: number;
    hardMaxBytes?: number;
    outputFormat?: "auto" | "jpeg" | "png";
    preserveSourceBytes?: boolean;
  }>;
};

export type PreparedNoteImageDto = {
  readonly ref: PreparedNoteImageRef;
  readonly mimeType: "image/jpeg" | "image/png";
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly sha256: string;
};

export type BibliographyFormatRef = {
  readonly id: string;
};

export type BibliographyFormatDto = {
  readonly ref: BibliographyFormatRef;
  readonly label: string;
  readonly fileExtension: string;
  readonly contentType: string;
  readonly availability: "available" | "unavailable";
  readonly optionsSchema: JsonObject | null;
};

export type BibliographyRenderRequestDto = {
  readonly itemRefs: PortableItemRef[];
  readonly formatPreference: BibliographyFormatRef[];
  readonly formatOptions?: JsonObject;
};

export type BibliographyRenderResultDto = {
  readonly content: string;
  readonly requestedFormats: BibliographyFormatRef[];
  readonly usedFormat: BibliographyFormatDto;
  readonly fallbackUsed: boolean;
  readonly issues: StableIssueDto[];
};

export type WorkflowToastRequestDto = {
  readonly text: string;
  readonly type?: "default" | "success" | "error";
};

export type WorkflowProgressToastRequestDto = {
  readonly text: string;
  readonly progress?: number;
};

export type WorkflowProgressToastUpdateDto = {
  readonly text?: string;
  readonly progress?: number;
};

export type WorkflowProgressToastController = Readonly<{
  update(input: WorkflowProgressToastUpdateDto): void;
  close(): void;
}>;

export type WorkflowRuntimeLogRequestDto = {
  readonly level: "debug" | "info" | "warn" | "error";
  readonly stage: string;
  readonly message: string;
  readonly operation?: string;
  readonly phase?: string;
  readonly details?: JsonObject;
};

export type WorkflowAddonOwner = Readonly<{
  getConfig(): AddonIdentityDto;
}>;

export type WorkflowEnvironmentOwner = Readonly<{
  getInfo(): WorkflowEnvironmentInfo;
}>;

export type WorkflowPreparedImageOwner = Readonly<{
  prepareForNoteEmbedding(
    input: PrepareNoteImageRequestDto,
    control?: WorkflowCallControl,
  ): Promise<PreparedNoteImageDto>;
}>;

export type WorkflowBibliographyOwner = Readonly<{
  listFormats(control?: WorkflowCallControl): Promise<BibliographyFormatDto[]>;
  render(
    input: BibliographyRenderRequestDto,
    control?: WorkflowCallControl,
  ): Promise<BibliographyRenderResultDto>;
}>;

export type WorkflowClipboardOwner = Readonly<{
  readText(control?: WorkflowCallControl): Promise<string | null>;
  writeText(text: string, control?: WorkflowCallControl): Promise<void>;
  hasText(control?: WorkflowCallControl): Promise<boolean>;
  clear(control?: WorkflowCallControl): Promise<void>;
}>;

export type WorkflowEditorOwner = Readonly<{
  openSession(
    input: Omit<
      import("../modules/workflow/ui/workflowEditorHost").WorkflowEditorOpenArgs,
      "rendererId" | "renderer"
    > & {
      renderer: import("../modules/workflow/ui/workflowEditorHost").WorkflowEditorRenderer;
    },
  ): ReturnType<
    typeof import("../modules/workflow/ui/workflowEditorHost").openWorkflowEditorSession
  >;
}>;

export type WorkflowNotificationOwner = Readonly<{
  toast(input: WorkflowToastRequestDto): void;
  createProgress(
    input: WorkflowProgressToastRequestDto,
  ): WorkflowProgressToastController;
}>;

export type WorkflowLoggingOwner = Readonly<{
  appendRuntimeLog(input: WorkflowRuntimeLogRequestDto): void;
}>;

/** Canonical portable representation of a Zotero creator. */
export type CreatorDto =
  | {
      representation: "two_field";
      creatorType: string;
      firstName: string;
      lastName: string;
    }
  | {
      representation: "single_field";
      creatorType: string;
      name: string;
    };

export type ItemSummaryBaseDto = {
  ref: PortableItemRef;
  kind: "regular" | "note" | "attachment" | "annotation";
  itemType: string;
  title: string;
  parentRef: PortableItemRef | null;
  state: "active" | "trashed";
  revision: string;
  tags: string[];
  collectionRefs: PortableCollectionRef[];
};

export type RegularItemSummaryDto = ItemSummaryBaseDto & {
  kind: "regular";
  creators: CreatorDto[];
  date: string;
  year: string | null;
  publicationTitle: string;
};

export type LibraryItemSearchRequestDto = SynthesisSearchRequest &
  SynthesisLibrarySearchScope & {
    sourceKinds?: SynthesisSearchSourceKind[];
  };

export type LibraryItemSearchHit = {
  item: RegularItemSummaryDto;
  matches: Array<{
    source: SynthesisEvidenceSource;
    sourceVersion: string;
    location: SynthesisEvidenceLocation;
    matchedTerms: string[];
    phraseMatch: boolean;
  }>;
};

export type LibraryItemSearchResultDto =
  SynthesisSearchResult<LibraryItemSearchHit>;

export type NoteItemSummaryDto = ItemSummaryBaseDto & {
  kind: "note";
  textExcerpt: string;
  textLength: number;
  htmlLength: number;
};

export type AttachmentLinkMode =
  | "stored_file"
  | "stored_url"
  | "linked_file"
  | "linked_url"
  | "embedded_image";

export type AttachmentItemSummaryDto = ItemSummaryBaseDto & {
  kind: "attachment";
  filename: string | null;
  contentType: string | null;
  linkMode: AttachmentLinkMode;
  fileState: "available" | "missing" | "not_applicable";
};

export type AnnotationItemSummaryDto = ItemSummaryBaseDto & {
  kind: "annotation";
  annotationType: string;
  pageLabel: string | null;
  textExcerpt: string;
};

export type ItemSummaryDto =
  | RegularItemSummaryDto
  | NoteItemSummaryDto
  | AttachmentItemSummaryDto
  | AnnotationItemSummaryDto;

export type RegularItemDetailDto = RegularItemSummaryDto & {
  fields: Record<string, string>;
  relatedRefs: PortableItemRef[];
  childCounts: {
    notes: number;
    attachments: number;
    annotations: number;
  };
  createdAt: string;
  modifiedAt: string;
};

export type NoteSummaryDto = {
  ref: PortableItemRef;
  parentRef: PortableItemRef | null;
  title: string;
  textExcerpt: string;
  textLength: number;
  htmlLength: number;
  revision: string;
};

export type NoteDetailDto = {
  kind: "ordinary";
  ref: PortableItemRef;
  parentRef: PortableItemRef | null;
  title: string;
  format: "html" | "text";
  content: string;
  revision: string;
};

export type ManagedNoteKind =
  | "custom"
  | "conversation-note"
  | "digest"
  | "references"
  | "citation-analysis"
  | "literature-score";

export type ManagedNoteDetailDto = {
  kind: "managed";
  noteKind: ManagedNoteKind;
  ref: PortableItemRef;
  parentRef: PortableItemRef | null;
  title: string;
  payload: JsonValue;
  payloadBytes: number;
  detailBytes: number;
  revision: string;
  provenance?: {
    sourceRef?: PortableItemRef;
    referencesBasis?: string;
  };
  health?: {
    state: "current" | "stale";
    currentReferencesBasis?: string;
  };
  derived?: {
    markdown?: string;
    representativeImage?: {
      attachmentRef: PortableItemRef;
      alt: string;
    };
  };
};

export type NoteDetailResultDto = NoteDetailDto | ManagedNoteDetailDto;

export type NoteDetailOptionsDto = {
  format: "html" | "text";
};

export type NotePayloadOptionsDto = {
  payloadType: string;
};

export type NotePayloadIssueDto =
  | { code: "anchor_stale"; retryable: true }
  | { code: "attachment_missing"; retryable: false }
  | { code: "attachment_unreadable"; retryable: true }
  | { code: "content_invalid"; retryable: false };

export type NotePayloadSummaryDto = {
  payloadType: string;
  noteKind: string;
  version: string;
  format: "json" | "markdown" | "text";
  encoding: string;
  estimatedBytes: number;
  source:
    | { kind: "inline" }
    | {
        kind: "embedded_attachment";
        attachmentRef: PortableItemRef;
      };
  state: "available" | "stale" | "missing" | "invalid";
  issues: NotePayloadIssueDto[];
};

export type NotePayloadValueDto = {
  summary: NotePayloadSummaryDto;
  value: JsonValue;
};

export type LibraryPageRequestDto = Readonly<{
  limit?: number;
  cursor?: string;
}>;

export type LibraryListItemNotesPageDto = Readonly<{
  notes: NoteSummaryDto[];
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: number;
}>;

export type LibraryListNotePayloadsPageDto = Readonly<{
  payloads: NotePayloadSummaryDto[];
  limit: number;
  scanned: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: null;
}>;

export type AttachmentDetailDto = {
  ref: PortableItemRef;
  parentRef: PortableItemRef | null;
  revision: string;
  title: string;
  filename: string | null;
  contentType: string | null;
  charset: string | null;
  url: string | null;
  linkMode: AttachmentLinkMode;
  role: "ordinary" | "note_image" | "note_payload";
  createdAt: string;
  file:
    | {
        state: "available";
        path: string;
        sizeBytes: number;
        modifiedAt: string | null;
      }
    | { state: "missing" }
    | { state: "not_applicable" };
};

export type LibraryListItemAttachmentsPageDto = Readonly<{
  attachments: AttachmentDetailDto[];
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: number;
}>;

export type AnnotationDetailDto = {
  ref: PortableItemRef;
  itemRef: PortableItemRef;
  attachmentRef: PortableItemRef;
  revision: string;
  annotationType: string;
  text: string;
  comment: string;
  color: string | null;
  location: {
    pageIndex: number | null;
    pageLabel: string | null;
    sortIndex: string;
    position: JsonObject | null;
  };
  tags: string[];
  createdAt: string;
  modifiedAt: string;
};

export type LibraryListAnnotationsPageDto = Readonly<{
  annotations: AnnotationDetailDto[];
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: number;
}>;

export type ItemDetailDto =
  | { kind: "regular"; item: RegularItemDetailDto }
  | { kind: "note"; item: NoteSummaryDto }
  | { kind: "attachment"; item: AttachmentDetailDto }
  | { kind: "annotation"; item: AnnotationDetailDto };

export type PortableRegularItemDto = {
  schema: "zotero-agents.portable-regular-item.v1";
  itemType: string;
  fields: Record<string, string>;
  creators: CreatorDto[];
  tags: string[];
};

export type MetadataLookupRequestDto = {
  type: "DOI" | "ISBN" | "arXiv" | "PMID";
  value: string;
};

export type MetadataTranslationEvidenceDto = {
  normalizedIdentifier: string;
  candidateCount: number;
  matchingCandidateCount: number;
  translators: Array<{ id: string; label: string }>;
};

export type MetadataLookupResultDto =
  | {
      outcome: "matched";
      item: PortableRegularItemDto;
      evidence: MetadataTranslationEvidenceDto;
    }
  | {
      outcome: "ambiguous";
      candidates: PortableRegularItemDto[];
      evidence: MetadataTranslationEvidenceDto;
    }
  | {
      outcome: "not_found";
      reason: "no_translator" | "no_candidate" | "identifier_mismatch";
      evidence: MetadataTranslationEvidenceDto;
    };

export type MaterializedAttachmentFileDto =
  | {
      state: "available";
      resourceRef: ResourceRef;
      filename: string;
      contentType: string | null;
      sizeBytes: number;
      sha256: string;
    }
  | { state: "missing"; issue: StableIssueDto }
  | { state: "not_applicable" };

export type MaterializedAttachmentDto = {
  sourceRef: PortableItemRef;
  metadata: AttachmentDetailDto;
  file: MaterializedAttachmentFileDto;
};

export type MaterializedNoteDto = {
  managedArtifact?: Pick<
    ManagedNoteDetailDto,
    "noteKind" | "payload" | "provenance"
  >;
  source: { ref: PortableItemRef; revision: string };
  content: {
    format: "html" | "text";
    value: string;
    embeddedImages: Array<{
      slot: string;
      resourceRef: ResourceRef;
      altText: string | null;
      mimeType: "image/jpeg" | "image/png";
      sizeBytes: number;
      sha256: string;
    }>;
  };
  tags: string[];
  payloads: NotePayloadValueDto[];
};

export type MaterializedPaperDto = {
  source: { ref: PortableItemRef; revision: string };
  item: PortableRegularItemDto;
  collectionRefs: PortableCollectionRef[];
  relatedRefs: PortableItemRef[];
  notes: MaterializedNoteDto[];
  attachments: MaterializedAttachmentDto[];
  annotations: AnnotationDetailDto[];
  issues: StableIssueDto[];
};

export type MaterializePapersRequestDto = {
  paperRefs: PortableItemRef[];
  missingFilePolicy: "require_complete" | "record_missing";
  failurePolicy?: "fail_fast" | "record_partial";
  includeNotes?: boolean;
};

export type MaterializePapersResultDto = {
  papers: MaterializedPaperDto[];
  completeness: "complete" | "incomplete";
  issues: StableIssueDto[];
  recovery?: ExportRecoveryDto[];
};

export type ImportNoteDto = {
  noteId: string;
  content: {
    format: "html" | "text";
    value: string;
    embeddedImages?: Array<{
      slot: string;
      resourceRef: ResourceRef;
      altText?: string;
      preserveSourceBytes?: boolean;
    }>;
  };
  tags: string[];
  payloads: NotePayloadValueDto[];
};

export type ImportAttachmentDto = {
  attachmentId: string;
  source:
    | {
        kind: "stored_file";
        main: { resourceRef: ResourceRef; targetFilename?: string };
        companions?: Array<{
          resourceRef: ResourceRef;
          targetRelativePath: string;
        }>;
      }
    | { kind: "linked_url"; url: string }
    | { kind: "stored_url"; url: string };
  metadata?: {
    title?: string;
    contentType?: string;
    charset?: string;
    originalUrl?: string;
  };
};

export type ImportPaperGraphDto =
  | {
      graphId: string;
      target: { kind: "create" };
      item: PortableRegularItemDto;
      collectionRefs: PortableCollectionRef[];
      notes: ImportNoteDto[];
      attachments: ImportAttachmentDto[];
      relatedGraphIds: string[];
      relatedExistingRefs: PortableItemRef[];
    }
  | {
      graphId: string;
      target: {
        kind: "existing";
        itemRef: PortableItemRef;
        expectedRevision: string;
      };
    };

export type ImportPapersRequestDto = {
  operationId: string;
  libraryId?: number;
  papers: ImportPaperGraphDto[];
};

export type ImportPaperResultDto =
  | {
      graphId: string;
      outcome: "reused";
      itemRef: PortableItemRef;
      revision: string;
    }
  | {
      graphId: string;
      outcome: "committed";
      consistencyGroupId: string;
      itemRef: PortableItemRef;
      revision: string;
      noteRefs: Array<{ noteId: string; ref: PortableItemRef }>;
      attachmentRefs: Array<{ attachmentId: string; ref: PortableItemRef }>;
      receiptId: string;
    }
  | {
      graphId: string;
      outcome: "failed" | "rolled_back" | "repair_required";
      consistencyGroupId: string;
      attemptId: string;
    }
  | {
      graphId: string;
      outcome: "not_started";
      reason: "canceled" | "dependency_failed";
      blockingGraphIds: string[];
    };

export type ImportPapersResultDto = {
  schema: "zotero-agents.research-import.v1";
  operationId: string;
  libraryId: number;
  outcome: "complete" | "partial" | "failed" | "canceled" | "repair_required";
  papers: ImportPaperResultDto[];
  receipts: MutationReceipt[];
  attempts: MutationAttemptReport[];
  counts: {
    requested: number;
    reused: number;
    committed: number;
    failed: number;
    rolledBack: number;
    repairRequired: number;
    notStarted: number;
  };
};

export type CollectionDto = {
  ref: PortableCollectionRef;
  name: string;
  parentRef: PortableCollectionRef | null;
  revision: string;
  state: "active";
  path: string[];
};

export type LibraryListItemsRequestDto = {
  libraryId?: number;
  collectionRef?: PortableCollectionRef;
  tag?: string;
  itemType?: string;
  filter?: string;
  limit?: number;
  cursor?: string;
};

export type LibraryListItemsPageDto = {
  items: ItemSummaryDto[];
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  totalScanned: number;
  criteria: {
    libraryId: number;
    collectionRef: PortableCollectionRef | null;
    tag: string | null;
    itemType: string | null;
    filter: string | null;
    order: "stable_identity";
  };
};

export type LibraryListCollectionsRequestDto = {
  libraryId?: number;
  limit?: number;
  cursor?: string;
};

export type LibraryListCollectionsPageDto = {
  collections: CollectionDto[];
  libraryId: number;
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: number;
  order: "stable_identity";
};

export type SavedSearchDto = Readonly<{
  ref: PortableSavedSearchRef;
  name: string;
}>;

export type LibraryListSavedSearchesRequestDto = Readonly<{
  libraryId?: number;
  limit?: number;
  cursor?: string;
}>;

export type LibraryListSavedSearchesPageDto = Readonly<{
  savedSearches: SavedSearchDto[];
  libraryId: number;
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  returned: number;
  total: number;
  order: "stable_identity";
}>;

export type LibraryTraversalRequestDto = {
  libraryId?: number;
  scope: "top-level-regular";
  collectionRef?: PortableCollectionRef;
  tag?: string;
  itemType?: string;
  filter?: string;
  resumeCursor?: string;
  pageSize?: number;
  maxItems?: number;
  maxPages?: number;
  maxDurationMs?: number;
};

export type LibraryTraversalBatchDto = {
  batchIndex: number;
  items: LibraryTraversalItemDto[];
};

export type LibraryTraversalItemDto = RegularItemSummaryDto & {
  tagDigest: string;
};

export type LibraryTraversalCompletionEvidenceDto = {
  evidenceId: string;
  criteriaDigest: string;
  coverageDigest: string;
  completedAt: string;
};

export type LibraryTraversalCompleted = {
  outcome: "completed";
  libraryId: number;
  scope: "top-level-regular";
  visitedItems: number;
  visitedBatches: number;
  completionEvidence: LibraryTraversalCompletionEvidenceDto;
};

export type LibraryTraversalResultDto =
  | LibraryTraversalCompleted
  | {
      outcome: "canceled";
      libraryId: number;
      visitedItems: number;
      visitedBatches: number;
    }
  | {
      outcome: "resource_limited";
      libraryId: number;
      visitedItems: number;
      visitedBatches: number;
      reason: "max_items" | "max_pages" | "max_duration";
      resumeCursor: string;
    };

export type SelectedItemsPageRequestDto = Readonly<{
  limit?: number;
  cursor?: string;
}>;

export type SelectedItemSummaryDto = Readonly<{
  ref: PortableItemRef;
  itemType: string;
  title?: string;
  parentRef?: PortableItemRef;
}>;

export type SelectedItemsPageDto = Readonly<{
  items: SelectedItemSummaryDto[];
  returned: number;
  total: number;
  hasMore: boolean;
  nextCursor: string | null;
}>;

export type CurrentViewSourceDto =
  | Readonly<{
      kind: "collection";
      ref: PortableCollectionRef;
      name: string;
      libraryId: number;
    }>
  | Readonly<{
      kind: "saved-search";
      ref: PortableSavedSearchRef;
      name: string;
    }>
  | Readonly<{
      kind: "library";
      libraryId: number;
      name?: string;
    }>
  | Readonly<{
      kind: "special";
      type: string;
      libraryId?: number;
      label?: string;
    }>;

export type CurrentViewDto = {
  target: "library" | "reader";
  libraryIds: number[];
  selectedSources: CurrentViewSourceDto[];
  libraryId?: number;
  selectionEmpty: boolean;
  currentItem?: {
    ref: PortableItemRef;
    title?: string;
  };
  currentCollection?: {
    ref: PortableCollectionRef;
    name: string;
  };
};

export type NavigationSelectionInputDto = {
  items: PortableItemRef[];
};

export type WorkflowProgressEvent = Readonly<{
  phase: string;
  completed: number;
  total?: number;
  unit: "items" | "bytes";
}>;

export type WorkflowCallControl = Readonly<{
  signal?: CancellationSignal;
  onProgress?: (progress: WorkflowProgressEvent) => void;
  target?: Readonly<{
    resolveAndValidate(): _ZoteroTypes.MainWindow | null | undefined;
  }>;
}>;

export type WorkflowHostCreatorDto = {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
};

export type WorkflowHostMutationReceiptOperation =
  | "item.create"
  | "item.updateMetadata"
  | "item.changeType"
  | "item.remove"
  | "item.updateTags"
  | "item.addRelated"
  | "item.removeRelated"
  | "collection.create"
  | "collection.update"
  | "collection.updateMembership"
  | "collection.remove"
  | "notes.create"
  | "notes.updateContent"
  | "notes.remove"
  | "notes.upsertPayload"
  | "attachments.create"
  | "attachments.updateMetadata"
  | "attachments.replaceFile"
  | "attachments.move"
  | "attachments.remove"
  | "statusTags.transition"
  | "trash.setItemsState"
  | "literature.ingest"
  | "managed_note.write_custom"
  | "managed_note.write_conversation"
  | "literature_artifact.upsert_digest"
  | "literature_artifact.upsert_references"
  | "literature_artifact.upsert_citation_analysis"
  | "literature_artifact.upsert_score"
  /** Internal authority identity for a trusted multi-note parent-set commit. */
  | "managed_note.apply_parent_set"
  | "researchBundles.importPapers";

export type MutationOperation =
  | "item.create"
  | "item.updateMetadata"
  | "item.changeType"
  | "item.remove"
  | "item.updateTags"
  | "item.addRelated"
  | "item.removeRelated"
  | "collection.create"
  | "collection.update"
  | "collection.updateMembership"
  | "collection.remove"
  | "notes.create"
  | "notes.updateContent"
  | "notes.remove"
  | "notes.upsertPayload"
  | "attachments.create"
  | "attachments.updateMetadata"
  | "attachments.replaceFile"
  | "attachments.move"
  | "attachments.remove"
  | "statusTags.transition"
  | "trash.setItemsState"
  | "literature.ingest"
  | "managed_note.write_custom"
  | "managed_note.write_conversation"
  | "literature_artifact.upsert_digest"
  | "literature_artifact.upsert_references"
  | "literature_artifact.upsert_citation_analysis"
  | "literature_artifact.upsert_score";

export type MutationPreviewOperation = MutationOperation;

export type RemovalDisposition = "permanent";
export type RemovalOutcome =
  | "trashed"
  | "permanently_deleted"
  | "already_trashed"
  | "already_absent";

export type ItemMutationVersionDto = {
  revision: string;
  state: "active" | "trashed" | "deleted";
};

export type CollectionMutationVersionDto = {
  revision: string;
  state: "active" | "deleted";
};

export type MutationEntityRef =
  | { kind: "item"; ref: PortableItemRef }
  | { kind: "collection"; ref: PortableCollectionRef };

export type MutationChangeDto =
  | {
      entity: { kind: "item"; ref: PortableItemRef };
      effect: "created" | "updated" | "trashed" | "deleted" | "unchanged";
      before: ItemMutationVersionDto | null;
      after: ItemMutationVersionDto;
    }
  | {
      entity: { kind: "collection"; ref: PortableCollectionRef };
      effect: "created" | "updated" | "deleted" | "unchanged";
      before: CollectionMutationVersionDto | null;
      after: CollectionMutationVersionDto;
    };

export type MutationReceipt = {
  schema: "zotero-agents.mutation-receipt.v1";
  receiptId: string;
  operationId: string;
  operation: WorkflowHostMutationReceiptOperation;
  outcome: "committed" | "unchanged";
  committedAt: string;
  effectDigest: string;
  changes: MutationChangeDto[];
};

export type MutationAttemptStatus =
  | "failed"
  | "canceled"
  | "unknown"
  | "repair_required";

export type MutationPhase =
  | "validation"
  | "reservation"
  | "read"
  | "staging"
  | "commit"
  | "verification"
  | "compensation"
  | "cleanup";

export type MutationRecovery =
  | "none"
  | "retry_same_operation"
  | "refresh_and_retry_new_operation"
  | "reconcile"
  | "manual_repair";

import type {
  WorkflowHostErrorCode,
  WorkflowHostErrorDetailsByCode,
} from "./workflowHostErrorContract";

export type MutationAttemptError = {
  [Code in WorkflowHostErrorCode]: {
    code: Code;
    phase: MutationPhase;
    recovery: MutationRecovery;
    message?: string;
    details: WorkflowHostErrorDetailsByCode[Code];
  };
}[WorkflowHostErrorCode];

export type MutationAttemptReport = {
  schema: "zotero-agents.mutation-attempt.v1";
  attemptId: string;
  operationId: string;
  operation: WorkflowHostMutationReceiptOperation;
  status: MutationAttemptStatus;
  error: MutationAttemptError;
  affectedRefs: MutationEntityRef[];
  residualRefs: MutationEntityRef[];
};

export type MutationExecutionResult<TResult extends object> =
  | {
      outcome: "committed" | "unchanged";
      receipt: MutationReceipt;
      result: TResult;
    }
  | {
      outcome: MutationAttemptStatus;
      attempt: MutationAttemptReport;
    };

export type MutationItemResultDto = JsonObject & {
  ref: PortableItemRef;
  revision: string;
  itemType: string;
  title: string;
};

export type MutationCollectionResultDto = JsonObject & {
  ref: PortableCollectionRef;
  revision: string;
  name: string;
};

export type ItemRemovalResultDto = JsonObject & {
  itemRef: PortableItemRef;
  outcome: RemovalOutcome;
};

export type RelatedItemMutationOutcome =
  | "added"
  | "removed"
  | "already_present"
  | "already_absent";

export type RelatedItemMutationResultDto = JsonObject & {
  sourceRef: PortableItemRef;
  relatedRefs: PortableItemRef[];
  relations: Array<{
    relatedRef: PortableItemRef;
    outcome: RelatedItemMutationOutcome;
  }>;
  sourceRevision: string;
};

export type CollectionMembershipResultDto = JsonObject & {
  collection: MutationCollectionResultDto;
  addedRefs: PortableItemRef[];
  removedRefs: PortableItemRef[];
};

export type CollectionRemovalResultDto = JsonObject & {
  removedRef: PortableCollectionRef;
};

export type ItemCreateRequest = {
  operation: "item.create";
  operationId: string;
  libraryId?: number;
  itemType: string;
  fields: Record<string, string>;
  creators?: WorkflowHostCreatorDto[];
  initialTags?: string[];
  collectionRefs?: PortableCollectionRef[];
  initialRelatedRefs?: PortableItemRef[];
};

export type ItemUpdateMetadataRequest = {
  operation: "item.updateMetadata";
  operationId: string;
  itemRef: PortableItemRef;
  patch: {
    fields?: Record<string, string | null>;
    creators?: WorkflowHostCreatorDto[];
  };
};

export type ItemChangeTypeRequest = {
  operation: "item.changeType";
  operationId: string;
  itemRef: PortableItemRef;
  targetItemType: string;
  incompatibleData: "reject" | "move_to_extra" | "drop";
};

export type ItemRemoveRequest = {
  operation: "item.remove";
  operationId: string;
  itemRef: PortableItemRef;
  disposition: "permanent";
  childPolicy: "reject_if_present" | "cascade";
};

export type ItemUpdateTagsRequest = {
  operation: "item.updateTags";
  operationId: string;
  itemRef: PortableItemRef;
  add: string[];
  remove: string[];
};

export type ItemRelatedRequest = {
  operation: "item.addRelated" | "item.removeRelated";
  operationId: string;
  sourceRef: PortableItemRef;
  relatedRefs: PortableItemRef[];
};

export type ItemAddRelatedRequest = ItemRelatedRequest & {
  operation: "item.addRelated";
};
export type ItemRemoveRelatedRequest = ItemRelatedRequest & {
  operation: "item.removeRelated";
};

export type CollectionCreateRequest = {
  operation: "collection.create";
  operationId: string;
  name: string;
  placement:
    | { kind: "root"; libraryId?: number }
    | { kind: "child"; parentRef: PortableCollectionRef };
  initialMemberRefs?: PortableItemRef[];
};

export type CollectionUpdateRequest = {
  operation: "collection.update";
  operationId: string;
  collectionRef: PortableCollectionRef;
  patch: { name?: string; parentRef?: PortableCollectionRef | null };
};

export type CollectionUpdateMembershipRequest = {
  operation: "collection.updateMembership";
  operationId: string;
  collectionRef: PortableCollectionRef;
  add: PortableItemRef[];
  remove: PortableItemRef[];
};

export type CollectionRemoveRequest = {
  operation: "collection.remove";
  operationId: string;
  collectionRef: PortableCollectionRef;
  childPolicy: "reject_if_present" | "cascade";
};

export type MutationExecuteRequest =
  | ItemCreateRequest
  | ItemUpdateMetadataRequest
  | ItemChangeTypeRequest
  | ItemRemoveRequest
  | ItemUpdateTagsRequest
  | ItemAddRelatedRequest
  | ItemRemoveRelatedRequest
  | CollectionCreateRequest
  | CollectionUpdateRequest
  | CollectionUpdateMembershipRequest
  | CollectionRemoveRequest
  | (NoteCreateRequestDto & { operation: "notes.create" })
  | (NoteUpdateContentRequestDto & { operation: "notes.updateContent" })
  | (NoteRemoveRequestDto & { operation: "notes.remove" })
  | (NotePayloadUpsertRequestDto & { operation: "notes.upsertPayload" })
  | (AttachmentCreateRequestDto & { operation: "attachments.create" })
  | (AttachmentUpdateMetadataRequestDto & {
      operation: "attachments.updateMetadata";
    })
  | (AttachmentReplaceFileRequestDto & {
      operation: "attachments.replaceFile";
    })
  | (AttachmentMoveRequestDto & { operation: "attachments.move" })
  | (AttachmentRemoveRequestDto & { operation: "attachments.remove" })
  | (StatusTagTransitionRequestDto & { operation: "statusTags.transition" })
  | TrashSetItemsStateRequest
  | LiteratureIngestRequestDto
  | (ManagedNoteWriteRequestDto & { operation: "managed_note.write_custom" })
  | (ManagedNoteWriteRequestDto & {
      operation: "managed_note.write_conversation";
    })
  | (LiteratureDigestUpsertRequestDto & {
      operation: "literature_artifact.upsert_digest";
    })
  | (LiteratureReferencesUpsertRequestDto & {
      operation: "literature_artifact.upsert_references";
    })
  | (LiteratureCitationAnalysisUpsertRequestDto & {
      operation: "literature_artifact.upsert_citation_analysis";
    })
  | (LiteratureScoreUpsertRequestDto & {
      operation: "literature_artifact.upsert_score";
    });

export type MutationRequestByOperation = {
  "item.create": ItemCreateRequest;
  "item.updateMetadata": ItemUpdateMetadataRequest;
  "item.changeType": ItemChangeTypeRequest;
  "item.remove": ItemRemoveRequest;
  "item.updateTags": ItemUpdateTagsRequest;
  "item.addRelated": ItemAddRelatedRequest;
  "item.removeRelated": ItemRemoveRelatedRequest;
  "collection.create": CollectionCreateRequest;
  "collection.update": CollectionUpdateRequest;
  "collection.updateMembership": CollectionUpdateMembershipRequest;
  "collection.remove": CollectionRemoveRequest;
  "notes.create": NoteCreateRequestDto & { operation: "notes.create" };
  "notes.updateContent": NoteUpdateContentRequestDto & {
    operation: "notes.updateContent";
  };
  "notes.remove": NoteRemoveRequestDto & { operation: "notes.remove" };
  "notes.upsertPayload": NotePayloadUpsertRequestDto & {
    operation: "notes.upsertPayload";
  };
  "attachments.create": AttachmentCreateRequestDto & {
    operation: "attachments.create";
  };
  "attachments.updateMetadata": AttachmentUpdateMetadataRequestDto & {
    operation: "attachments.updateMetadata";
  };
  "attachments.replaceFile": AttachmentReplaceFileRequestDto & {
    operation: "attachments.replaceFile";
  };
  "attachments.move": AttachmentMoveRequestDto & {
    operation: "attachments.move";
  };
  "attachments.remove": AttachmentRemoveRequestDto & {
    operation: "attachments.remove";
  };
  "statusTags.transition": StatusTagTransitionRequestDto & {
    operation: "statusTags.transition";
  };
  "trash.setItemsState": TrashSetItemsStateRequest;
  "literature.ingest": LiteratureIngestRequestDto;
  "managed_note.write_custom": ManagedNoteWriteRequestDto & {
    operation: "managed_note.write_custom";
  };
  "managed_note.write_conversation": ManagedNoteWriteRequestDto & {
    operation: "managed_note.write_conversation";
  };
  "literature_artifact.upsert_digest": LiteratureDigestUpsertRequestDto & {
    operation: "literature_artifact.upsert_digest";
  };
  "literature_artifact.upsert_references": LiteratureReferencesUpsertRequestDto & {
    operation: "literature_artifact.upsert_references";
  };
  "literature_artifact.upsert_citation_analysis": LiteratureCitationAnalysisUpsertRequestDto & {
    operation: "literature_artifact.upsert_citation_analysis";
  };
  "literature_artifact.upsert_score": LiteratureScoreUpsertRequestDto & {
    operation: "literature_artifact.upsert_score";
  };
};

export type MutationResultByOperation = {
  "item.create": { item: MutationItemResultDto };
  "item.updateMetadata": { item: MutationItemResultDto };
  "item.changeType": { item: MutationItemResultDto };
  "item.remove": ItemRemovalResultDto;
  "item.updateTags": { item: MutationItemResultDto };
  "item.addRelated": RelatedItemMutationResultDto;
  "item.removeRelated": RelatedItemMutationResultDto;
  "collection.create": { collection: MutationCollectionResultDto };
  "collection.update": { collection: MutationCollectionResultDto };
  "collection.updateMembership": CollectionMembershipResultDto;
  "collection.remove": CollectionRemovalResultDto;
  "notes.create": { note: NoteSummaryDto };
  "notes.updateContent": { note: NoteSummaryDto };
  "notes.remove": NoteRemovalResultDto;
  "notes.upsertPayload": NotePayloadUpsertResultDto;
  "attachments.create": { attachment: AttachmentDetailDto };
  "attachments.updateMetadata": { attachment: AttachmentDetailDto };
  "attachments.replaceFile": AttachmentReplaceFileResultDto;
  "attachments.move": AttachmentMoveResultDto;
  "attachments.remove": AttachmentRemovalResultDto;
  "statusTags.transition": StatusTagTransitionResultDto;
  "trash.setItemsState": TrashSetItemsStateResultDto;
  "literature.ingest": LiteratureIngestResultDto;
  "managed_note.write_custom": ManagedNoteWriteResultDto;
  "managed_note.write_conversation": ManagedNoteWriteResultDto;
  "literature_artifact.upsert_digest": LiteratureArtifactUpsertResultDto;
  "literature_artifact.upsert_references": LiteratureArtifactUpsertResultDto;
  "literature_artifact.upsert_citation_analysis": LiteratureArtifactUpsertResultDto;
  "literature_artifact.upsert_score": LiteratureArtifactUpsertResultDto;
};

export type ItemChangeTypeDataEntryDto =
  | { kind: "field"; field: string; value: string }
  | { kind: "creator"; index: number; creator: WorkflowHostCreatorDto };

export type ItemChangeTypePlan = {
  itemRef: PortableItemRef;
  sourceRevision: string;
  sourceItemType: string;
  targetItemType: string;
  incompatibleData: "reject" | "move_to_extra" | "drop";
  preservedFields: Record<string, string>;
  preservedCreators: WorkflowHostCreatorDto[];
  remappedFields: Array<{
    sourceField: string;
    targetField: string;
    value: string;
  }>;
  movedToExtra: Array<{
    source: ItemChangeTypeDataEntryDto;
    serializedLine: string;
  }>;
  dropped: ItemChangeTypeDataEntryDto[];
  resultFields: Record<string, string>;
  resultCreators: WorkflowHostCreatorDto[];
};

export type ItemPermanentRemovePlan = {
  itemRef: PortableItemRef;
  revision: string;
  childPolicy: "reject_if_present" | "cascade";
  children: Array<{
    ref: PortableItemRef;
    kind: "note" | "attachment" | "annotation";
    revision: string;
  }>;
  managedResources: {
    storedFiles: number;
    noteImages: number;
    notePayloads: number;
    linkedFilesPreserved: number;
  };
  relationInvalidations: Array<{
    sourceRef: PortableItemRef;
    relatedRef: PortableItemRef;
  }>;
};

export type CollectionRemovePlan = {
  collectionRef: PortableCollectionRef;
  childPolicy: "reject_if_present" | "cascade";
  deletedCollections: Array<{
    ref: PortableCollectionRef;
    revision: string;
  }>;
  detachedMemberships: Array<{
    collectionRef: PortableCollectionRef;
    itemRef: PortableItemRef;
    itemRevision: string;
  }>;
};

export type MutationPreviewRequestByOperation = {
  [Operation in MutationOperation]: Omit<
    MutationRequestByOperation[Operation],
    "operationId"
  >;
};

export type MutationPreviewRequest =
  MutationPreviewRequestByOperation[MutationPreviewOperation];

export type MutationPlanByOperation = {
  "item.changeType": ItemChangeTypePlan;
  "item.remove": ItemPermanentRemovePlan;
  "collection.remove": CollectionRemovePlan;
} & {
  [Operation in Exclude<
    MutationOperation,
    "item.changeType" | "item.remove" | "collection.remove"
  >]: JsonObject;
};

export type MutationEntityObservationDto =
  | {
      entity: { kind: "item"; ref: PortableItemRef };
      version: ItemMutationVersionDto;
    }
  | {
      entity: { kind: "collection"; ref: PortableCollectionRef };
      version: CollectionMutationVersionDto;
    };

export type MutationPreviewResult<TPlan extends object> = {
  schema: "zotero-agents.mutation-preview.v1";
  operation: MutationPreviewOperation;
  outcome: "would_change" | "unchanged";
  observedAt: string;
  domainPlanDigest: string;
  plan: TPlan;
};

export type MutationOperationObservation =
  | { state: "running" }
  | {
      state: "settled";
      result: MutationExecutionResult<JsonObject>;
    }
  | { state: "unavailable" };

export type NoteContentInput = {
  format: "html" | "text";
  value: string;
  embeddedImages?: Array<{
    slot: string;
    preparedImage: PreparedNoteImageRef;
    altText?: string;
  }>;
};

export type NoteCreateRequestDto = {
  operationId: string;
  placement:
    | {
        kind: "top_level";
        libraryId?: number;
        collectionRefs?: PortableCollectionRef[];
      }
    | { kind: "child"; parentRef: PortableItemRef };
  content: NoteContentInput;
  initialTags?: string[];
};
export type NoteUpdateContentRequestDto = {
  operationId: string;
  noteRef: PortableItemRef;
  content: NoteContentInput;
};
export type NoteRemoveRequestDto = {
  operationId: string;
  noteRef: PortableItemRef;
  disposition: RemovalDisposition;
};
export type LogicalNotePayloadDto = {
  payloadType: string;
  noteKind: string;
  schemaVersion: string;
  format: "json" | "markdown" | "text";
  value: JsonValue;
};
export type NotePayloadUpsertRequestDto = {
  operationId: string;
  noteRef: PortableItemRef;
  payload: LogicalNotePayloadDto;
};

export type ManagedNoteWriteTargetDto =
  | { kind: "create"; parentRef: PortableItemRef }
  | { kind: "update"; noteRef: PortableItemRef };

export type ManagedNoteWriteRequestDto = {
  operationId: string;
  target: ManagedNoteWriteTargetDto;
  content: { title: string; markdown: string };
};

export type LiteratureDigestUpsertRequestDto = {
  operationId: string;
  parentRef: PortableItemRef;
  markdown: string;
};

export type LiteratureReferencesUpsertRequestDto = {
  operationId: string;
  parentRef: PortableItemRef;
  references: SourceReferenceArtifact;
};

export type LiteratureCitationAnalysisUpsertRequestDto = {
  operationId: string;
  parentRef: PortableItemRef;
  citationAnalysis: CitationAnalysisArtifact;
};

export type LiteratureScoreUpsertRequestDto = {
  operationId: string;
  parentRef: PortableItemRef;
  score: LiteratureScoreArtifact;
};

export type LiteratureArtifactApplyAnalysisRequestDto = {
  operationId: string;
  parentRef: PortableItemRef;
  compactCitationSnippets?: true;
  digest?: {
    markdown: string;
    sourceRef?: PortableItemRef;
    representativeImage?: {
      preparedImage: PreparedNoteImageRef;
      altText?: string;
    };
  };
  references?: SourceReferenceArtifact;
  citationAnalysis?: CitationAnalysisArtifact;
  score?: LiteratureScoreArtifact;
  matchingMetadata?: JsonObject;
};

export type ManagedNoteWriteResultDto = {
  note: ManagedNoteDetailDto;
};

export type LiteratureArtifactUpsertResultDto = {
  note: ManagedNoteDetailDto;
  dependentStale?: boolean;
  referencesBasis?: string;
};

export type LiteratureArtifactApplyAnalysisResultDto = {
  notes: ManagedNoteDetailDto[];
  dependentStale?: boolean;
  referencesBasis?: string;
  citationSnippetCompaction?: {
    truncatedSnippetCount: number;
    finalMaxCharacters: number;
    originalPayloadBytes: number;
    finalPayloadBytes: number;
  };
};

export type NoteRemovalResultDto = JsonObject & {
  noteRef: PortableItemRef;
  outcome: RemovalOutcome;
};
export type NotePayloadUpsertResultDto = JsonObject & {
  note: NoteSummaryDto;
  payload: NotePayloadSummaryDto;
  outcome: "created" | "replaced" | "unchanged";
};

export type WorkflowFileRef =
  | { kind: "local_path"; path: string }
  | {
      kind: "resource";
      resourceRef: { kind: "workflow_resource"; id: string };
    };
export type StoredFileInput = {
  source: WorkflowFileRef;
  targetFilename?: string;
};
export type CompanionFileInput = {
  source: WorkflowFileRef;
  targetRelativePath: string;
};
export type AttachmentPlacementDto =
  | {
      kind: "top_level";
      libraryId?: number;
      collectionRefs?: PortableCollectionRef[];
    }
  | { kind: "child"; parentRef: PortableItemRef };
export type WorkflowAttachmentSourceDto =
  | {
      kind: "stored_file";
      main: StoredFileInput;
      companions?: CompanionFileInput[];
    }
  | { kind: "linked_file"; path: string }
  | { kind: "linked_url"; url: string }
  | { kind: "stored_url"; url: string };

export type AttachmentContentManifestDto = Readonly<{
  schema: "zotero-agents.attachment-content.v1";
  identity: string;
  main: Readonly<{
    relativePath: string;
    sizeBytes: number;
    sha256: string;
  }>;
  companions: ReadonlyArray<
    Readonly<{
      relativePath: string;
      sizeBytes: number;
      sha256: string;
    }>
  >;
}>;

export type CanonicalStoredAttachmentSourceDto = {
  kind: "stored_file";
  content: AttachmentContentManifestDto;
  targetFilename?: string;
  companions?: Array<{ targetRelativePath: string }>;
};

export type CanonicalAttachmentSourceDto =
  | CanonicalStoredAttachmentSourceDto
  | { kind: "linked_url"; url: string }
  | { kind: "stored_url"; url: string };

export type AttachmentMetadataDto = {
  title?: string;
  contentType?: string;
  charset?: string;
  originalUrl?: string;
};

export type AttachmentCreateRequestDto = {
  operationId: string;
  placement: AttachmentPlacementDto;
  source: CanonicalAttachmentSourceDto;
  metadata?: AttachmentMetadataDto;
};

export type WorkflowAttachmentCreateRequestDto = Omit<
  AttachmentCreateRequestDto,
  "source"
> & {
  source: Exclude<WorkflowAttachmentSourceDto, { kind: "linked_file" }>;
};
export type AttachmentUpdateMetadataRequestDto = {
  operationId: string;
  attachmentRef: PortableItemRef;
  patch: {
    title?: string | null;
    url?: string | null;
    contentType?: string | null;
    charset?: string | null;
  };
};
export type AttachmentReplaceFileRequestDto = {
  operationId: string;
  attachmentRef: PortableItemRef;
  source: CanonicalStoredAttachmentSourceDto;
};
export type WorkflowAttachmentReplaceFileRequestDto = Omit<
  AttachmentReplaceFileRequestDto,
  "source"
> & {
  source: Extract<WorkflowAttachmentSourceDto, { kind: "stored_file" }>;
};
export type AttachmentMoveRequestDto = {
  operationId: string;
  attachmentRef: PortableItemRef;
  placement: AttachmentPlacementDto;
};
export type AttachmentRemoveRequestDto = {
  operationId: string;
  attachmentRef: PortableItemRef;
  disposition: RemovalDisposition;
};
export type AttachmentReplaceFileResultDto = JsonObject & {
  attachment: AttachmentDetailDto;
  outcome: "replaced" | "unchanged";
};
export type AttachmentMoveResultDto = JsonObject & {
  attachment: JsonObject;
  outcome: "moved" | "unchanged";
};
export type AttachmentRemovalResultDto = JsonObject & {
  attachmentRef: PortableItemRef;
  outcome: RemovalOutcome;
};

export type StatusTagKey =
  | "need-metadata-curation"
  | "need-fulltext"
  | "need-markdown"
  | "need-analysis"
  | "need-deep-reading";
export type StatusTagValue =
  | "status:need-metadata-curation"
  | "status:need-fulltext"
  | "status:need-markdown"
  | "status:need-analysis"
  | "status:need-deep-reading";
export type StatusTagTransitionRequestDto = {
  operationId: string;
  itemRef: PortableItemRef;
  add?: StatusTagKey[];
  remove?: StatusTagKey[];
};
export type StatusTagTransitionResultDto = JsonObject & {
  itemRef: PortableItemRef;
  added: StatusTagValue[];
  removed: StatusTagValue[];
  unchanged: StatusTagValue[];
  revision: string;
};

export type TrashSetItemsStateRequest = {
  operation: "trash.setItemsState";
  operationId: string;
  itemRefs: PortableItemRef[];
  state: "trashed" | "active";
};

export type TrashSetItemsStateResultDto = JsonObject & {
  state: "trashed" | "active";
  explicitRefs: PortableItemRef[];
  expandedRefs: PortableItemRef[];
};

export type LiteratureIngestPaperDto = {
  itemType: string;
  fields: Record<string, string | number | boolean | null>;
  creators: WorkflowHostCreatorDto[];
  identifiers: {
    doi?: string;
    arxiv?: string;
    pmid?: string;
    isbn?: string;
  };
  landingUrl?: string;
  pdfUrl?: string;
  attachLandingUrlOnMissingPdf?: boolean;
};

export type LiteratureIngestRequestDto = {
  operation: "literature.ingest";
  operationId: string;
  libraryId?: number;
  collectionRef?: PortableCollectionRef;
  paper: LiteratureIngestPaperDto;
};

export type LiteratureIngestEnrichmentOutcomeDto =
  | { kind: "pdf" | "landing"; outcome: "attached" | "skipped" }
  | {
      kind: "pdf" | "landing";
      outcome: "failed";
      code: string;
    };

export type LiteratureIngestResultDto = JsonObject & {
  item: MutationItemResultDto;
  collectionRef: PortableCollectionRef | null;
  itemOutcome: "created" | "existing";
  collectionOutcome: "added" | "already_present" | "not_requested";
  enrichment: LiteratureIngestEnrichmentOutcomeDto[];
};

export type {
  WorkflowHostErrorCode,
  WorkflowHostErrorData,
  WorkflowHostErrorDetailsByCode,
} from "./workflowHostErrorContract";

import type { ZoteroHostCapabilityBroker } from "../modules/zoteroHostCapabilityBroker";
export type WorkflowHostLiveReadAdapters = {
  context: Pick<
    ZoteroHostCapabilityBroker["context"],
    "getCurrentView" | "getSelectedItems"
  >;
  library: Pick<
    ZoteroHostCapabilityBroker["library"],
    | "listItems"
    | "searchItems"
    | "traverseItems"
    | "listCollections"
    | "listSavedSearches"
    | "getItemDetail"
    | "getItemNotes"
    | "getNoteDetail"
    | "listNotePayloads"
    | "getNotePayload"
    | "getItemAttachments"
    | "listAnnotations"
    | "exportPortableItems"
  >;
};

import type { WorkflowResultContext } from "../modules/workflowExecution/resultContext";
import type { ProductStorageApi } from "../modules/workflow/catalog/workflowProductStore";
import type {
  SynthesisDeliveryContext,
  SynthesisJsonObject,
  SynthesisJsonValue,
  SynthesisEvidenceSearchRequest,
  SynthesisEvidenceSearchResult,
  SynthesisLiteratureDigestApplyRequest,
  SynthesisLiteratureDigestApplyResult,
  SynthesisPaperArtifactsRequest,
  SynthesisPaperArtifactsResult,
  SynthesisTagDiscardResult,
  SynthesisTagAuditReplaceRequest,
  SynthesisTagCommandResult,
  SynthesisTagMutationResult,
  SynthesisTagPromotionResult,
  SynthesisTagSelectionRequest,
  SynthesisTagStageResult,
  SynthesisTagSuggestionStageRequest,
  SynthesisTagStagedSuggestion,
  SynthesisTagVocabularySnapshot,
  SynthesisTagVocabularySaveRequest,
  SynthesisTopicApplyRequest,
  SynthesisTopicApplyResult,
  SynthesisTopicContextRequest,
  SynthesisHostTopicContextResult,
  SynthesisTopicPlanApplyRequest,
  SynthesisTopicPlanApplyResult,
  SynthesisTopicReportRequest,
  SynthesisTopicReportResult,
  SynthesisTopicSearchRequest,
  SynthesisTopicSearchResult,
  TagAuditRunRequestDto,
  TagAuditRunResultDto,
  TagAuditStagingEntry,
  TagRegulationAcknowledgementResultDto,
  TagVocabularyRegulatorExportDto,
} from "../../packages/synthesis-contracts/src/index";
import type {
  BuiltinStatusKey,
  BuiltinStatusTag,
} from "../modules/synthesis/builtinTagPolicy";
export type { WorkflowResultContext } from "../modules/workflowExecution/resultContext";

export type WorkflowParameterType = "string" | "number" | "boolean" | "array";

export type WorkflowParameterOptionsSource = {
  kind: "zotero.collections" | "synthesis.topics" | string;
  library?: "current" | "user" | number;
  includeEmpty?: boolean;
  valueFormat?: "collectionRef" | "topicId" | string;
  labelFormat?: "path" | "title" | string;
  allowStale?: boolean;
  filter?: "all" | "updatable" | "planned" | string;
};

export type WorkflowParameterOption = {
  value: string;
  label: string;
  description?: string;
  meta?: {
    kind: string;
    libraryId?: number;
    collectionKey?: string;
    collectionId?: number | string;
    name?: string;
    path?: string[];
    [key: string]: unknown;
  };
};

export type WorkflowParameterSchema = {
  type: WorkflowParameterType;
  required?: boolean;
  visible_if?: {
    parameter: string;
    equals: boolean;
  };
  title?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  items?: {
    type: "string";
  };
  allowCustom?: boolean;
  optionsSource?: WorkflowParameterOptionsSource;
  min?: number;
  max?: number;
  integer?: boolean;
};

export type WorkflowI18nLocaleMessages = Record<string, string>;

export type WorkflowI18nMessages = Record<string, WorkflowI18nLocaleMessages>;

export type WorkflowI18nSpec = {
  defaultLocale?: string;
  messages?: WorkflowI18nMessages;
};

export type WorkflowPackageI18nSpec = {
  defaultLocale?: string;
  locales?: Record<string, string>;
};

export type WorkflowLocalizationResources = {
  packageDefaultLocale?: string;
  packageMessages?: WorkflowI18nMessages;
};

export type WorkflowDisplaySpec = {
  core?: boolean;
  emoji?: string;
};

export type WorkflowHooksSpec = {
  preflight?: string;
  buildRequest?: string;
  normalizeSettings?: string;
  applyResult: string;
};

export type WorkflowSelectionCountRule = {
  min?: number;
  max?: number;
  exact?: number;
};

export type WorkflowInputMemberKind =
  | "selection"
  | "parent"
  | "child"
  | "attachment"
  | "note"
  | "generated-note"
  | "digest-image-target";

export type WorkflowInputGrouping =
  | { mode: "each" }
  | { mode: "all" }
  | { mode: "parent" };

export type WorkflowSelectionRequirements = {
  selection?: {
    counts?: {
      parents?: WorkflowSelectionCountRule;
      attachments?: WorkflowSelectionCountRule;
      notes?: WorkflowSelectionCountRule;
      children?: WorkflowSelectionCountRule;
      total?: WorkflowSelectionCountRule;
    };
    allowMixed?: boolean;
  };
  candidates?: WorkflowSelectionCountRule;
};

export type WorkflowSelectionSelector =
  | {
      policy: "input-member";
      source: "selected" | "related";
    }
  | {
      policy: "selection";
    }
  | {
      policy: "literature-source";
    }
  | {
      policy: "generated-note-candidates";
    }
  | {
      policy: "digest-representative-image";
    };

export type WorkflowSelectionFilter =
  | {
      kind: "source-file-exists";
      phase: "availability";
    }
  | {
      kind: "candidates-per-parent";
      phase: "availability";
      counts: WorkflowSelectionCountRule;
    }
  | {
      kind: "generated-note-kinds-absent";
      phase: "availability";
      noteKinds: string[];
    }
  | WorkflowGeneratedNoteReadinessFilter
  | {
      kind: "artifact-absent";
      phase: "availability" | "execute";
      target: "deep-reading-html" | "mineru-markdown" | "translator-markdown";
      parameter?: string;
    };

export type WorkflowGeneratedNotePayloadRequirement = {
  pointer: string;
  const?: string | number | boolean | null;
  enum?: JsonPrimitive[];
  type?: "string" | "number" | "array" | "object";
  minimum?: number;
  maximum?: number;
  length?: number;
};

export type WorkflowGeneratedNoteArtifactSpec = {
  id: string;
  noteKinds: string[];
  payload?: {
    type: string;
    requirements?: WorkflowGeneratedNotePayloadRequirement[];
  };
};

export type WorkflowGeneratedNoteReadinessFilter = {
  kind: "generated-note-readiness";
  phase: "availability";
  artifacts: WorkflowGeneratedNoteArtifactSpec[];
  modes: Array<{
    id: string;
    allAvailable?: string[];
    allUnavailable?: string[];
    default?: boolean;
  }>;
  acceptModes: string[];
};

export type WorkflowGeneratedNoteReadinessResult = {
  mode: string;
  accepted: boolean;
  evidenceHash: string;
  artifacts: Record<
    string,
    {
      status: "available" | "missing" | "invalid";
      noteIds: number[];
      payload?: unknown;
      diagnostics: string[];
    }
  >;
};

export type WorkflowValidateSelectionSpec = {
  require?: WorkflowSelectionRequirements;
  select: WorkflowSelectionSelector;
  filters: WorkflowSelectionFilter[];
};

export type WorkflowInputsSpec = {
  member: {
    kind: WorkflowInputMemberKind;
    accepts?: {
      mime?: string[];
    };
  };
  grouping: WorkflowInputGrouping;
};

export type WorkflowTriggerSpec = {
  requiresSelection: boolean;
};

export type WorkflowExecutionSpec = {
  mcp?: {
    requiredTools?: string[];
  };
  zoteroHostAccess?: {
    required?: boolean;
    acquisition?: boolean;
    allowWriteApprovalBypass?: boolean;
  };
  poll_interval_ms?: number;
  timeout_ms?: number;
  feedback?: {
    showNotifications?: boolean;
  };
};

export type WorkflowInvocationMode = "interactive" | "non-interactive";

export type WorkflowResourceRequirement = {
  id: string;
  direction: "input" | "output";
  kind: "file" | "archive";
  cardinality: "one" | "many";
  required: boolean;
  accept?: {
    contentTypes?: string[];
    extensions?: string[];
    maxCount?: number;
    maxBytes?: number;
  };
  suggestedName?: string;
};

export type WorkflowResourceBindings = {
  schema: "zotero-bridge.workflow-resources.v1";
  inputs: Record<string, { fileIds: string[] }>;
  outputs: Record<string, { delivery: "bridge-download" }>;
};

export type WorkflowResourceFile = {
  ref?: ResourceRef;
  slotId?: string;
  fileId: string;
  path: string;
  displayName: string;
  contentType: string;
  size?: number;
  sha256?: string;
  kind?: "file" | "archive";
  sizeBytes?: number;
};

export type WorkflowResourceMaterializeFileRequestDto = {
  slotId: string;
  sourcePath: string;
  displayName?: string;
  contentType?: string;
  kind?: "file" | "archive";
};

export type WorkflowResourceOutputDescriptor = {
  ref?: ResourceRef;
  slotId: string;
  fileId: string;
  sourceKind: "workflow-artifact";
  displayName: string;
  contentType: string;
  size?: number;
  sizeBytes?: number;
  sha256?: string;
  createdAt: string;
  expiresAt: string;
  downloadCommand: string;
};

export type WorkflowResourceApi = {
  mode: WorkflowInvocationMode;
  getInput: (slotId: string) => WorkflowResourceFile | null;
  getInputs: (slotId: string) => WorkflowResourceFile[];
  get: (ref: ResourceRef) => Promise<WorkflowResourceFile>;
  materializeFile: (
    input: WorkflowResourceMaterializeFileRequestDto,
    control?: WorkflowCallControl,
  ) => Promise<WorkflowResourceFile>;
  allocateOutput: (args: {
    slotId: string;
    suggestedName?: string;
    contentType?: string;
  }) => Promise<{ allocationId?: string; slotId?: string; path: string }>;
  publishOutput: (args: {
    allocationId?: string;
    slotId: string;
    path: string;
    displayName?: string;
    contentType?: string;
  }) => Promise<WorkflowResourceOutputDescriptor>;
  listOutputs: () => WorkflowResourceOutputDescriptor[];
};

export type WorkflowResearchBundleApi = {
  materializePapers: (
    request: MaterializePapersRequestDto,
    control?: WorkflowCallControl,
  ) => Promise<MaterializePapersResultDto>;
  importPapers: (
    request: ImportPapersRequestDto,
    control?: WorkflowCallControl,
  ) => Promise<ImportPapersResultDto>;
};

export type WorkflowFileStatDto = {
  path: string;
  kind: "file" | "directory" | "other";
  sizeBytes: number | null;
  modifiedAt: string | null;
};

export type WorkflowFileListRequestDto = {
  path: string;
  recursive?: boolean;
  maxDepth?: number;
};

export type WorkflowFileListEntryDto = {
  relativePath: string;
  kind: "file" | "directory" | "other";
  sizeBytes: number | null;
  modifiedAt: string | null;
};

export type WorkflowFileListResultDto = {
  rootPath: string;
  entries: WorkflowFileListEntryDto[];
  totalEntries: number;
  totalFileBytes: number;
};

export type WorkflowFileRemoveResultDto = { removed: boolean };

export type LibrarySnapshotRequestDto =
  import("../../packages/synthesis-contracts/src/index").ZoteroLibrarySnapshotRequestDto;
export type LibrarySnapshotBatchDto =
  import("../../packages/synthesis-contracts/src/index").ZoteroLibrarySnapshotBatchDto;
export type LibrarySnapshotResultDto =
  import("../../packages/synthesis-contracts/src/index").ZoteroLibrarySnapshotWorkflowResultDto;
export type StatusTagPolicyDto = Readonly<Record<StatusTagKey, StatusTagValue>>;
export type WorkflowFileCopyRequestDto = {
  sourcePath: string;
  targetPath: string;
  overwrite?: boolean;
};
export type WorkflowFileMoveRequestDto = WorkflowFileCopyRequestDto;
export type WorkflowFileRemoveRequestDto = {
  path: string;
  recursive?: boolean;
  missing?: "error" | "ignore";
};
export type WorkflowMakeDirectoryRequestDto = {
  path: string;
  recursive?: boolean;
  exclusive?: boolean;
};
export type WorkflowInputFileMaterializationRequestDto =
  import("./workflowInputMaterialization").ScopedWorkflowInputMaterializationRequest;
export type WorkflowMaterializedFileDto = {
  path: string;
  sizeBytes: number;
  sha256: string;
};
export type FilePickerFilterDto = {
  label: string;
  extensions: string[];
};
export type FilePickerRequestDto = {
  title?: string;
  initialDirectory?: string;
  filters?: FilePickerFilterDto[];
};
export type SaveFilePickerRequestDto = FilePickerRequestDto & {
  suggestedName?: string;
};
export type WorkflowArchiveEntryDto =
  import("./archive").WorkflowArchiveEntryDto;
export type WorkflowArchiveMeasureRequestDto = {
  entries: import("./archive").WorkflowArchiveEntryDto[];
};
export type WorkflowArchiveMeasureResultDto =
  import("./archive").WorkflowArchiveMeasureResultDto;
export type WorkflowArchiveWriteRequestDto = {
  targetPath: string;
  entries: import("./archive").WorkflowArchiveEntryDto[];
};
export type WorkflowArchiveWriteResultDto =
  import("./archive").WorkflowArchiveMeasureResultDto & { targetPath: string };
export type WorkflowArchiveExtractRequestDto = {
  sourcePath: string;
  limits?: import("./archive").WorkflowArchiveExtractionLimits;
};
export type WorkflowExtractedArchive =
  import("./archive").WorkflowExtractedArchive;
export type WorkflowResourceFileDto = WorkflowResourceFile;
export type WorkflowResourceAllocationRequestDto = {
  slotId: string;
  suggestedName?: string;
  contentType?: string;
};
export type WorkflowResourceAllocationDto = {
  allocationId?: string;
  slotId?: string;
  path: string;
};
export type WorkflowResourcePublishRequestDto = {
  allocationId?: string;
  slotId: string;
  path: string;
  displayName?: string;
  contentType?: string;
};
export type WorkflowResourceOutputDescriptorDto =
  WorkflowResourceOutputDescriptor;

export type WorkflowEditorSessionRequest<
  TState extends JsonValue,
  TContext extends JsonValue,
  _TResult extends JsonValue,
> = Omit<
  import("../modules/workflow/ui/workflowEditorHost").WorkflowEditorOpenArgs<
    TState,
    TContext
  >,
  "rendererId" | "renderer"
> & {
  renderer: import("../modules/workflow/ui/workflowEditorHost").WorkflowEditorRenderer<
    TState,
    TContext
  >;
};
export type WorkflowEditorSessionResult<TResult extends JsonValue> = Omit<
  import("../modules/workflow/ui/workflowEditorHost").WorkflowEditorOpenResult,
  "result"
> & { result?: TResult };

export type WorkflowHostApiV12 = Readonly<{
  version: 12;
  interactionMode: "interactive" | "non_interactive";
  addon: WorkflowAddonOwner;
  environment: WorkflowEnvironmentOwner;
  context: Readonly<{
    getCurrentView(): CurrentViewDto;
    getSelectedItems(
      request?: SelectedItemsPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<SelectedItemsPageDto>;
  }>;
  library: Readonly<{
    listItems(
      input: LibraryListItemsRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemsPageDto>;
    searchItems(
      input: LibraryItemSearchRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryItemSearchResultDto>;
    traverseItems(
      input: LibraryTraversalRequestDto,
      control: WorkflowCallControl,
      onBatch: (batch: LibraryTraversalBatchDto) => Promise<void> | void,
    ): Promise<LibraryTraversalResultDto>;
    withItemSnapshot(
      input: LibrarySnapshotRequestDto,
      control: WorkflowCallControl,
      onBatch: (batch: LibrarySnapshotBatchDto) => Promise<void> | void,
    ): Promise<LibrarySnapshotResultDto>;
    listCollections(
      input: LibraryListCollectionsRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListCollectionsPageDto>;
    listSavedSearches(
      input: LibraryListSavedSearchesRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListSavedSearchesPageDto>;
    getItemDetail(
      ref: PortableItemRef,
      control?: WorkflowCallControl,
    ): Promise<ItemDetailDto>;
    getItemNotes(
      parentRef: PortableItemRef,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemNotesPageDto>;
    getNoteDetail(
      noteRef: PortableItemRef,
      options: NoteDetailOptionsDto,
      control?: WorkflowCallControl,
    ): Promise<NoteDetailResultDto>;
    listNotePayloads(
      noteRef: PortableItemRef,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListNotePayloadsPageDto>;
    getNotePayload(
      noteRef: PortableItemRef,
      options: NotePayloadOptionsDto,
      control?: WorkflowCallControl,
    ): Promise<NotePayloadValueDto>;
    getItemAttachments(
      parentRef: PortableItemRef,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListItemAttachmentsPageDto>;
    listAnnotations(
      ref: PortableItemRef,
      page?: LibraryPageRequestDto,
      control?: WorkflowCallControl,
    ): Promise<LibraryListAnnotationsPageDto>;
    exportPortableItems(
      itemRefs: PortableItemRef[],
      control?: WorkflowCallControl,
    ): Promise<PortableRegularItemDto[]>;
  }>;
  metadata: Readonly<{
    translateIdentifier(
      input: MetadataLookupRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MetadataLookupResultDto>;
  }>;
  mutations: Readonly<{
    getOperation(
      input: { operationId: string },
      control?: WorkflowCallControl,
    ): Promise<MutationOperationObservation>;
    preview<K extends MutationPreviewOperation>(
      input: MutationPreviewRequestByOperation[K],
      control?: WorkflowCallControl,
    ): Promise<MutationPreviewResult<MutationPlanByOperation[K]>>;
    execute<K extends MutationOperation>(
      input: MutationRequestByOperation[K],
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<MutationResultByOperation[K]>>;
  }>;
  managedNotes: Readonly<{
    writeCustom(
      input: ManagedNoteWriteRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>;
    writeConversation(
      input: ManagedNoteWriteRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<ManagedNoteWriteResultDto>>;
  }>;
  literatureArtifacts: Readonly<{
    upsertDigest(
      input: LiteratureDigestUpsertRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertReferences(
      input: LiteratureReferencesUpsertRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertCitationAnalysis(
      input: LiteratureCitationAnalysisUpsertRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    upsertScore(
      input: LiteratureScoreUpsertRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<LiteratureArtifactUpsertResultDto>>;
    /** Workflow-local atomic composition; it is not a public mutation wire operation. */
    applyAnalysis(
      input: LiteratureArtifactApplyAnalysisRequestDto,
      control?: WorkflowCallControl,
    ): Promise<
      MutationExecutionResult<LiteratureArtifactApplyAnalysisResultDto>
    >;
  }>;
  notes: Readonly<{
    create(
      input: NoteCreateRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<{ note: NoteSummaryDto }>>;
    updateContent(
      input: NoteUpdateContentRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<{ note: NoteSummaryDto }>>;
    remove(
      input: NoteRemoveRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<NoteRemovalResultDto>>;
    upsertPayload(
      input: NotePayloadUpsertRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<NotePayloadUpsertResultDto>>;
  }>;
  images: WorkflowPreparedImageOwner;
  attachments: Readonly<{
    create(
      input: WorkflowAttachmentCreateRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<{ attachment: AttachmentDetailDto }>>;
    updateMetadata(
      input: AttachmentUpdateMetadataRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<{ attachment: AttachmentDetailDto }>>;
    replaceFile(
      input: WorkflowAttachmentReplaceFileRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<AttachmentReplaceFileResultDto>>;
    move(
      input: AttachmentMoveRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<AttachmentMoveResultDto>>;
    remove(
      input: AttachmentRemoveRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<AttachmentRemovalResultDto>>;
  }>;
  bibliography: WorkflowBibliographyOwner;
  researchBundles: Readonly<{
    materializePapers(
      input: MaterializePapersRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MaterializePapersResultDto>;
    importPapers(
      input: ImportPapersRequestDto,
      control?: WorkflowCallControl,
    ): Promise<ImportPapersResultDto>;
  }>;
  statusTags: Readonly<{
    getPolicy(): StatusTagPolicyDto;
    transition(
      input: StatusTagTransitionRequestDto,
      control?: WorkflowCallControl,
    ): Promise<MutationExecutionResult<StatusTagTransitionResultDto>>;
  }>;
  file: Readonly<{
    readText(path: string, control?: WorkflowCallControl): Promise<string>;
    writeText(
      path: string,
      content: string,
      control?: WorkflowCallControl,
    ): Promise<void>;
    readBytes(path: string, control?: WorkflowCallControl): Promise<Uint8Array>;
    writeBytes(
      path: string,
      bytes: Uint8Array | ArrayBuffer,
      control?: WorkflowCallControl,
    ): Promise<void>;
    copy(
      input: WorkflowFileCopyRequestDto,
      control?: WorkflowCallControl,
    ): Promise<void>;
    exists(path: string, control?: WorkflowCallControl): Promise<boolean>;
    makeDirectory(
      input: WorkflowMakeDirectoryRequestDto,
      control?: WorkflowCallControl,
    ): Promise<void>;
    materializeWorkflowInputFile(
      input: WorkflowInputFileMaterializationRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowMaterializedFileDto>;
    getTempDirectoryPath(): string;
    pickDirectory(input?: FilePickerRequestDto): Promise<string | null>;
    pickFile(input?: FilePickerRequestDto): Promise<string | null>;
    pickSaveFile(input?: SaveFilePickerRequestDto): Promise<string | null>;
    pickFiles(input?: FilePickerRequestDto): Promise<string[] | null>;
    stat(
      path: string,
      control?: WorkflowCallControl,
    ): Promise<WorkflowFileStatDto>;
    list(
      input: WorkflowFileListRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowFileListResultDto>;
    move(
      input: WorkflowFileMoveRequestDto,
      control?: WorkflowCallControl,
    ): Promise<void>;
    remove(
      input: WorkflowFileRemoveRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowFileRemoveResultDto>;
  }>;
  archive: Readonly<{
    measureEntries(
      input: WorkflowArchiveMeasureRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowArchiveMeasureResultDto>;
    writeZipAtomic(
      input: WorkflowArchiveWriteRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowArchiveWriteResultDto>;
    withExtractedZip<TResult>(
      input: WorkflowArchiveExtractRequestDto,
      control: WorkflowCallControl,
      callback: (
        archive: WorkflowExtractedArchive,
      ) => Promise<TResult> | TResult,
    ): Promise<TResult>;
  }>;
  resources: Readonly<{
    getInput(slotId: string): WorkflowResourceFileDto | null;
    getInputs(slotId: string): WorkflowResourceFileDto[];
    get(
      ref: ResourceRef,
      control?: WorkflowCallControl,
    ): Promise<WorkflowResourceFileDto>;
    materializeFile(
      input: WorkflowResourceMaterializeFileRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowResourceFileDto>;
    allocateOutput(
      input: WorkflowResourceAllocationRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowResourceAllocationDto>;
    publishOutput(
      input: WorkflowResourcePublishRequestDto,
      control?: WorkflowCallControl,
    ): Promise<WorkflowResourceOutputDescriptorDto>;
    listOutputs(): WorkflowResourceOutputDescriptorDto[];
  }>;
  clipboard: WorkflowClipboardOwner;
  editor: Readonly<{
    openSession<
      TState extends JsonValue,
      TContext extends JsonValue,
      TResult extends JsonValue,
    >(
      input: WorkflowEditorSessionRequest<TState, TContext, TResult>,
    ): Promise<WorkflowEditorSessionResult<TResult>>;
  }>;
  notifications: WorkflowNotificationOwner;
  logging: WorkflowLoggingOwner;
  synthesis: WorkflowSynthesisApi;
}>;

export type WorkflowResultSpec = {
  fetch?: {
    type?: "bundle" | "result";
  };
  final_step_id?: string;
  expects?: {
    result_json?: string;
    artifacts?: string[];
  };
};

export type WorkflowRequestSpec = {
  kind: string;
  create?: {
    skill_id?: string;
    mode: "auto" | "interactive";
    skill_source?: "local-package" | "installed";
  };
  input?: {
    upload?: {
      files?: Array<{
        key: string;
        from: "selected.markdown" | "selected.pdf" | "selected.source";
      }>;
    };
    [key: string]: unknown;
  };
  poll?: {
    interval_ms?: number;
    timeout_ms?: number;
  };
  sequence?: {
    steps?: Array<{
      id?: string;
      skill_id?: string;
      mode: "auto" | "interactive";
      input?: Record<string, unknown>;
      parameter?: Record<string, unknown>;
      fetch_type?: "bundle" | "result";
      workspace?: "new" | "reuse-workflow";
      apply_result?: {
        workflow_id?: string;
        on_failure?: "continue" | "fail_sequence";
      };
      handoff?: {
        bindings: Array<{
          kind: "value" | "file";
          target: string;
          source?: string;
          step?: string;
          required?: boolean;
          value?: unknown;
        }>;
      };
      include_if?:
        | {
            kind: "parameter";
            parameter: string;
            equals: string | number | boolean | null;
          }
        | {
            kind: "runtime";
            condition: string;
          };
      short_circuit?: {
        when?: {
          path?: string;
          equals?: string | number | boolean | null;
        };
        result?: "step_output";
      };
    }>;
  };
  [key: string]: unknown;
};

export type WorkflowManifest = {
  schemaVersion: 2;
  id: string;
  label: string;
  description?: string;
  executionModes?: Array<"auto" | "interactive">;
  supportedInvocationModes?: WorkflowInvocationMode[];
  resourceRequirements?: WorkflowResourceRequirement[];
  debug_only?: boolean;
  provider: string;
  version?: string;
  display?: WorkflowDisplaySpec;
  taskNameTemplate?: string;
  i18n?: WorkflowI18nSpec;
  parameters?: Record<string, WorkflowParameterSchema>;
  inputs: WorkflowInputsSpec;
  validateSelection: WorkflowValidateSelectionSpec;
  trigger: WorkflowTriggerSpec;
  execution?: WorkflowExecutionSpec;
  result?: WorkflowResultSpec;
  request?: WorkflowRequestSpec;
  hooks: WorkflowHooksSpec;
};

export type WorkflowPackageManifest = {
  id: string;
  version: string;
  workflows: string[];
  i18n?: WorkflowPackageI18nSpec;
};

export type HookHelpers = {
  resolveItemRef: (ref: Zotero.Item | number | string) => Zotero.Item;
  basenameOrFallback: (
    targetPath: string | undefined,
    fallback: string,
  ) => string;
  toHtmlNote: (title: string, body: string) => string;
  inspectGeneratedNoteReadiness: (
    parentRef: Zotero.Item | number | string,
    spec: WorkflowGeneratedNoteReadinessFilter,
  ) => Promise<WorkflowGeneratedNoteReadinessResult>;
};

export type WorkflowHostApi = WorkflowHostApiV12;

export type TagAuditRunWriter = Readonly<{
  append(entries: TagAuditStagingEntry[]): Promise<void>;
}>;

export type TagRegulationAcknowledgementRequestDto = {
  target: PortableItemRef;
  mutationReceipt: MutationReceipt;
};

export interface WorkflowSynthesisApi {
  searchEvidence(
    input: SynthesisEvidenceSearchRequest,
  ): Promise<SynthesisEvidenceSearchResult>;
  readonly workflowApply: Readonly<{
    applyLiteratureDigest(
      input: SynthesisLiteratureDigestApplyRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisLiteratureDigestApplyResult>;
    applyTopicPlan(
      input: SynthesisTopicPlanApplyRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTopicPlanApplyResult>;
    applyTopicSynthesisResult(
      input: SynthesisTopicApplyRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTopicApplyResult>;
  }>;
  readonly topics: Readonly<{
    getReport(
      input: SynthesisTopicReportRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTopicReportResult>;
    getContext(
      input: SynthesisTopicContextRequest,
      delivery?: SynthesisDeliveryContext,
      control?: WorkflowCallControl,
    ): Promise<SynthesisHostTopicContextResult>;
    search(
      input: SynthesisTopicSearchRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTopicSearchResult>;
  }>;
  readonly artifacts: Readonly<{
    readPaperArtifacts(
      input: SynthesisPaperArtifactsRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisPaperArtifactsResult>;
  }>;
  readonly tags: Readonly<{
    loadVocabulary(
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagVocabularySnapshot>;
    saveVocabulary(
      input: SynthesisTagVocabularySaveRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagMutationResult>;
    exportVocabularyForRegulator(
      control?: WorkflowCallControl,
    ): Promise<TagVocabularyRegulatorExportDto>;
    listStagedSuggestions(
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagStagedSuggestion[]>;
    stageSuggestions(
      input: SynthesisTagSuggestionStageRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagStageResult>;
    promoteStagedSuggestions(
      input: SynthesisTagSelectionRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagPromotionResult>;
    discardStagedSuggestions(
      input: SynthesisTagSelectionRequest,
      control?: WorkflowCallControl,
    ): Promise<SynthesisTagDiscardResult>;
    withAuditRun(
      input: TagAuditRunRequestDto,
      control: WorkflowCallControl,
      callback: (
        run: TagAuditRunWriter,
      ) => Promise<LibraryTraversalResultDto> | LibraryTraversalResultDto,
    ): Promise<TagAuditRunResultDto>;
    acknowledgeRegulation(
      input: TagRegulationAcknowledgementRequestDto,
      control?: WorkflowCallControl,
    ): Promise<TagRegulationAcknowledgementResultDto>;
  }>;
}

export type WorkflowRuntimeContext = {
  hostApi: WorkflowHostApi;
  hostApiVersion: number;
  invocationMode?: WorkflowInvocationMode;
  debugMode?: boolean;
  workflowId?: string;
  packageId?: string;
  workflowRootDir?: string;
  packageRootDir?: string;
  workflowSourceKind?: "official" | "dev-local" | "user" | "";
  hookName?: "preflight" | "buildRequest" | "applyResult" | "";
  locale?: string;
  /**
   * Read-only execution signal owned by the workflow runtime for the current
   * run. Callers must not create parallel run-cancellation state; pass it to
   * Workflow Host members through `WorkflowCallControl`.
   */
  signal?: CancellationSignal;
  fetch?: typeof globalThis.fetch | null;
  Buffer?: typeof globalThis.Buffer | null;
  btoa?: typeof globalThis.btoa | null;
  atob?: typeof globalThis.atob | null;
  TextEncoder?: typeof globalThis.TextEncoder | null;
  TextDecoder?: typeof globalThis.TextDecoder | null;
  FileReader?: typeof globalThis.FileReader | null;
};

export type WorkflowRuntimeInfrastructureContext = WorkflowRuntimeContext & {
  zotero: typeof Zotero;
  helpers: HookHelpers;
  workflowHostOverride?: WorkflowHostApi;
  addon?: typeof addon | null;
  workflowHostLiveReads?: WorkflowHostLiveReadAdapters;
  navigator?: typeof globalThis.navigator | null;
};

export type WorkflowPreflightDiagnostic = {
  code: string;
  message: string;
  details?: Record<string, unknown>;
};

export type WorkflowPreflightAggregatePlan = {
  id: string;
  mode: "single-apply";
  applyWhen: "all-succeeded";
  orderBy: "unit.order";
};

export type WorkflowPreflightUnit = {
  id: string;
  order?: number;
  label?: string;
  selectionContext?: unknown;
  context?: Record<string, unknown>;
};

export type WorkflowPreflightContext = {
  planId: string;
  unitId: string;
  unitOrder?: number;
  context?: Record<string, unknown>;
  aggregate?: {
    id: string;
    mode: "single-apply";
  };
};

export type WorkflowPreflightApplyInput = {
  resultJson: unknown;
  request?: unknown;
  runResult?: unknown;
  parent?: Zotero.Item | number | string | null;
};

export type WorkflowPreflightOutcome =
  | {
      kind: "continue";
      context?: Record<string, unknown>;
      diagnostics?: WorkflowPreflightDiagnostic[];
    }
  | {
      kind: "replace-units";
      units: WorkflowPreflightUnit[];
      aggregate?: WorkflowPreflightAggregatePlan;
      context?: Record<string, unknown>;
      diagnostics?: WorkflowPreflightDiagnostic[];
    }
  | {
      kind: "short-circuit-apply";
      apply: WorkflowPreflightApplyInput;
      context?: Record<string, unknown>;
      diagnostics?: WorkflowPreflightDiagnostic[];
    }
  | {
      kind: "skip";
      reason?: string;
      diagnostics?: WorkflowPreflightDiagnostic[];
    };

export type PreflightHook = (args: {
  selectionContext: unknown;
  manifest: WorkflowManifest;
  executionOptions?: {
    workflowParams?: Record<string, unknown>;
    providerOptions?: Record<string, unknown>;
  };
  runtime: WorkflowRuntimeContext;
}) => WorkflowPreflightOutcome | Promise<WorkflowPreflightOutcome>;

export type BuildRequestHook = (args: {
  selectionContext: unknown;
  preflight?: WorkflowPreflightContext;
  manifest: WorkflowManifest;
  executionOptions?: {
    workflowParams?: Record<string, unknown>;
    providerOptions?: Record<string, unknown>;
  };
  runtime: WorkflowRuntimeContext;
}) => unknown | Promise<unknown>;

export type WorkflowApplyDiagnostics = {
  warningCount?: number;
  warningCodeCounts?: Record<string, number>;
  outcome?: "completed" | "partial";
  partialCount?: number;
  reportPath?: string;
};

export type WorkflowApplyResult = Record<string, unknown> & {
  applyDiagnostics?: WorkflowApplyDiagnostics;
};

export type ApplyResultHook = (args: {
  parent: PortableItemRef | Zotero.Item | number | string | null;
  bundleReader: {
    readText: (entryPath: string) => Promise<string>;
    getExtractedDir?: () => Promise<string>;
  };
  resultContext?: WorkflowResultContext;
  productStorage?: ProductStorageApi;
  request?: unknown;
  runResult?: unknown;
  sequenceStep?: {
    id: string;
    index: number;
    workflowId: string;
    skillId: string;
    finalStep: boolean;
    phase: "sequence-step";
  };
  manifest: WorkflowManifest;
  runtime: WorkflowRuntimeContext;
  executionOptions?: {
    workflowParams?: Record<string, unknown>;
    providerOptions?: Record<string, unknown>;
  };
}) => WorkflowApplyResult | void | Promise<WorkflowApplyResult | void>;

export type NormalizeWorkflowSettingsHook = (
  args:
    | {
        phase: "persisted";
        workflowId: string;
        manifest: WorkflowManifest;
        previous: {
          backendId?: string;
          workflowParams?: Record<string, unknown>;
          providerOptions?: Record<string, unknown>;
        };
        incoming: {
          backendId?: string;
          workflowParams?: Record<string, unknown>;
          providerOptions?: Record<string, unknown>;
        };
        merged: {
          backendId?: string;
          workflowParams?: Record<string, unknown>;
          providerOptions?: Record<string, unknown>;
        };
      }
    | {
        phase: "execution";
        workflowId: string;
        manifest: WorkflowManifest;
        rawWorkflowParams: Record<string, unknown>;
        normalizedWorkflowParams: Record<string, unknown>;
      },
) => unknown;

export type WorkflowHooksModule = {
  preflight?: PreflightHook;
  buildRequest?: BuildRequestHook;
  normalizeSettings?: NormalizeWorkflowSettingsHook;
  applyResult: ApplyResultHook;
};

export type ResolvedBuildStrategy = "hook" | "declarative";
export type WorkflowHookExecutionMode =
  | "precompiled-host-hook"
  | "legacy-text-loader"
  | "node-native-module";

export type LoadedWorkflow = {
  manifest: WorkflowManifest;
  rootDir: string;
  packageId?: string;
  packageRootDir?: string;
  manifestPath?: string;
  localization?: WorkflowLocalizationResources;
  workflowSourceKind?: "official" | "dev-local" | "user" | "";
  hooks: WorkflowHooksModule;
  buildStrategy: ResolvedBuildStrategy;
  hookExecutionMode?: WorkflowHookExecutionMode;
  contentDigest?: string;
};

export type LoadedWorkflows = {
  workflows: LoadedWorkflow[];
  manifests: WorkflowManifest[];
  warnings: string[];
  errors: string[];
  diagnostics?: Array<{
    level: "warning" | "error";
    category:
      | "manifest_parse_error"
      | "manifest_validation_error"
      | "hook_missing_error"
      | "hook_import_error"
      | "hook_export_error"
      | "scan_path_error"
      | "scan_runtime_warning"
      | "skill_dependency_missing";
    message: string;
    entry?: string;
    workflowId?: string;
    path?: string;
    reason?: string;
  }>;
};
