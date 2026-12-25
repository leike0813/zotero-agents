import {
  ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA,
  assertAssistantWorkspacePublication,
  type AssistantWorkspaceOwner,
  type AssistantWorkspacePublicationOwner,
  type AssistantWorkspaceDomainChange,
  type AssistantWorkspacePublication,
  type AssistantWorkspacePublicationAck,
  type AssistantWorkspacePublicationCause,
} from "./assistantWorkspacePublication";
import { isWorkspacePublicationWireAssertAvailable } from "../../debugMode";
import { appendRuntimeLog } from "../../runtimeLogManager";
import {
  incrementAcpRuntimeMetric,
  observeAcpRuntimeDuration,
  readAcpRuntimePerformanceClockMs,
} from "../../acp/diagnostics/acpRuntimePerformanceProfiler";
import {
  AssistantWorkspaceTranscriptAccumulator,
  AssistantWorkspaceTranscriptProjection,
  type AssistantWorkspaceTranscriptMutation,
  type AssistantWorkspaceTranscriptMutationEvent,
  type AssistantWorkspaceTranscriptPage,
  type AssistantWorkspaceTranscriptRegion,
  transcriptPageMetadata,
} from "./assistantWorkspaceTranscriptPublication";

type CoordinatorOptions = {
  scopeKey: string;
  getActiveOwner: (
    source: AssistantWorkspaceOwner["source"],
  ) => AssistantWorkspaceOwner | null;
  post: (publication: AssistantWorkspacePublication) => boolean;
  onDroppedBeforeBuild?: (owner: AssistantWorkspaceOwner) => void;
  onTranscriptRebaseRequired?: (args: {
    owner: AssistantWorkspaceOwner;
    pageKey: string;
    reason: "gap" | "overflow" | "render-failed";
  }) => void | Promise<void>;
};

type PreparedPublication<
  T extends AssistantWorkspacePublication = AssistantWorkspacePublication,
> = T extends AssistantWorkspacePublication
  ? Omit<T, "deliverySequence">
  : never;

type TranscriptState = {
  owner: AssistantWorkspaceOwner;
  page: AssistantWorkspaceTranscriptPage | null;
  transcriptRevision: number;
  accumulator: AssistantWorkspaceTranscriptAccumulator;
  inFlight: AssistantWorkspacePublication | null;
  pendingSnapshots: PreparedPublication[];
  pendingMetadata: boolean;
  rebasePending: boolean;
  latestPiEventSeq?: number;
};

export class AssistantWorkspacePublicationCoordinator {
  private publicationSequence = 0;
  private deliverySequence = 0;
  private readonly regionRevisions = new Map<string, number>();
  private readonly regionSignatures = new Map<string, string>();
  private readonly publications = new Map<
    string,
    AssistantWorkspacePublication
  >();
  private readonly publicationPostWaiters = new Map<
    string,
    Set<(publication: AssistantWorkspacePublication | undefined) => void>
  >();
  private readonly transcripts = new Map<string, TranscriptState>();
  private readonly transcriptProjection =
    new AssistantWorkspaceTranscriptProjection();

  constructor(private readonly options: CoordinatorOptions) {}

  publishDomainChange(change: AssistantWorkspaceDomainChange) {
    if (change.kind !== "transcript") {
      return this.publishRegion({
        owner: change.owner,
        publicationKind: change.kind,
        cause: change.cause,
        payload: change.payload,
        force: change.force,
      });
    }
    if (change.transcript.form === "snapshot") {
      return this.publishTranscriptSnapshot({
        owner: change.owner,
        cause: change.cause,
        region: change.transcript.region,
        force: "force" in change ? change.force : undefined,
      });
    }
    if (change.transcript.form !== "mutations") return undefined;
    return this.publishTranscriptMutations({
      owner: change.owner,
      events: change.transcript.events,
      sourceEventSeq: change.transcript.sourceEventSeq,
      visibility: change.transcript.visibility,
    });
  }

  publishRegion(args: {
    owner: AssistantWorkspacePublicationOwner;
    publicationKind: Exclude<
      AssistantWorkspacePublication["publicationKind"],
      "transcript"
    >;
    cause: AssistantWorkspacePublicationCause;
    payload: AssistantWorkspacePublication["payload"];
    force?: boolean;
  }) {
    if (args.owner.ownerKey !== null && !this.isActive(args.owner)) {
      return this.drop(args.owner);
    }
    const signatureKey = `${args.owner.source}\n${args.owner.ownerKey}\n${args.publicationKind}`;
    const signatureStartedAtMs = readAcpRuntimePerformanceClockMs();
    const signature = JSON.stringify(args.payload);
    // Region-isolation cost metrics (R3). Synchronous observations only —
    // no control-flow change; no-ops unless a matching profile is active.
    const signatureLabels = {
      publicationSurface: args.owner.source,
      publicationKind: args.publicationKind,
    } as const;
    observeAcpRuntimeDuration(
      args.owner.ownerKey,
      "panel_signature_duration",
      signatureLabels,
      readAcpRuntimePerformanceClockMs() - signatureStartedAtMs,
    );
    incrementAcpRuntimeMetric(
      args.owner.ownerKey,
      "panel_signature",
      signatureLabels,
    );
    incrementAcpRuntimeMetric(
      args.owner.ownerKey,
      "panel_signature_bytes",
      signatureLabels,
      signature.length,
    );
    if (!args.force && this.regionSignatures.get(signatureKey) === signature) {
      incrementAcpRuntimeMetric(
        args.owner.ownerKey,
        "panel_signature_skip",
        signatureLabels,
      );
      return undefined;
    }
    const publication = this.publish({
      owner: args.owner,
      publicationKind: args.publicationKind,
      publicationForm: "region",
      publicationCause: args.cause,
      payload: args.payload,
    });
    if (publication) {
      this.regionSignatures.set(signatureKey, signature);
    }
    return publication;
  }

  publishTranscriptSnapshot(args: {
    owner: AssistantWorkspacePublicationOwner;
    cause: AssistantWorkspacePublicationCause;
    region: AssistantWorkspaceTranscriptRegion;
    force?: boolean;
  }): Pick<AssistantWorkspacePublication, "publicationId"> | undefined {
    if (args.owner.ownerKey === null) {
      if (args.region.status !== "idle" || args.region.owner !== null) {
        return undefined;
      }
      return this.publish({
        owner: args.owner,
        publicationKind: "transcript",
        publicationForm: "snapshot",
        publicationCause: args.cause,
        payload: args.region,
      });
    }
    if (!this.isActive(args.owner)) return this.drop(args.owner);
    if (
      args.region.owner?.source !== args.owner.source ||
      args.region.owner.ownerKey !== args.owner.ownerKey
    ) {
      return undefined;
    }
    const state = this.transcriptLane(args.owner);
    if (args.cause === "page-request") {
      if (!state.page || args.region.status !== "ready" || !args.region.page) {
        return undefined;
      }
      const publication = this.createPublication({
        owner: args.owner,
        publicationKind: "transcript",
        publicationForm: "snapshot",
        publicationCause: args.cause,
        payload: args.region,
      });
      state.pendingSnapshots.push(publication);
      this.pumpTranscriptLane(state);
      return publication;
    }
    // A Pi page cannot supersede events committed after its read.
    if (
      args.region.page &&
      state.latestPiEventSeq !== undefined &&
      args.region.page.sourceEventSeq < state.latestPiEventSeq
    ) {
      if (
        !state.rebasePending &&
        state.page &&
        state.page.sourceEventSeq >= state.latestPiEventSeq
      )
        return undefined;
      state.rebasePending = false;
      this.requestRebase(state, "gap");
      return undefined;
    }
    state.latestPiEventSeq = isPiOwner(args.owner)
      ? args.region.page?.sourceEventSeq
      : undefined;
    state.accumulator.drain();
    state.pendingMetadata = false;
    state.page = args.region.page;
    state.transcriptRevision = args.region.transcriptRevision;
    state.rebasePending = false;
    this.transcriptProjection.clear(args.owner);
    if (args.region.page) {
      this.transcriptProjection.registerSnapshot(args.owner, args.region.page);
    }
    const publication = this.createPublication({
      owner: args.owner,
      publicationKind: "transcript",
      publicationForm: "snapshot",
      publicationCause: args.cause,
      payload: args.region,
    });
    // A snapshot is a complete owner/page rebase. Any transcript work that has
    // not reached the shell yet is already represented by this snapshot and
    // must not be delivered ahead of it after the transport becomes ready.
    this.replacePendingSnapshots(state, [publication]);
    this.pumpTranscriptLane(state);
    return publication;
  }

  publishTranscriptMutations(args: {
    owner: AssistantWorkspaceOwner;
    events: readonly AssistantWorkspaceTranscriptMutationEvent[];
    sourceEventSeq: number;
    visibility: "live" | "boundary" | "silent";
  }) {
    if (!this.isActive(args.owner)) return this.drop(args.owner);
    const state = this.transcriptLane(args.owner);
    const pi = isPiOwner(args.owner);
    if (pi) {
      state.latestPiEventSeq = Math.max(
        state.latestPiEventSeq ?? 0,
        args.sourceEventSeq,
      );
    }
    if (!state.page) {
      this.requestRebase(state, "gap");
      return undefined;
    }
    const projected = args.events.reduce(
      (result, event) => {
        const next = this.transcriptProjection.project(args.owner, {
          boundary: event.boundary,
          mutation: event.mutation,
          cardinality: event.cardinality,
          visibility: args.visibility,
        });
        result.mutations.push(...next.mutations);
        result.visibleItemCountDelta += next.visibleItemCountDelta;
        return result;
      },
      {
        mutations: [] as AssistantWorkspaceTranscriptMutation[],
        visibleItemCountDelta: 0,
      },
    );
    const mutations = projected.mutations;
    const totalVisibleItemCount = Math.max(
      0,
      state.page.totalVisibleItemCount + projected.visibleItemCountDelta,
    );
    const startCursor = isTailPage(state.page)
      ? Math.max(
          projected.visibleItemCountDelta >= 0 ? state.page.startCursor : 0,
          totalVisibleItemCount - state.page.limit,
        )
      : state.page.startCursor;
    let previousCursor = state.page.previousCursor;
    if (startCursor !== state.page.startCursor) {
      // Only the Pi index knows the byte-limited page before the evicted row.
      previousCursor =
        startCursor > 0
          ? Math.max(0, startCursor - (pi ? 1 : state.page.limit))
          : null;
    }
    state.page = {
      ...state.page,
      sourceEventSeq: Math.max(
        state.page.sourceEventSeq,
        Math.floor(args.sourceEventSeq || 0),
      ),
      totalVisibleItemCount,
      startCursor,
      previousCursor,
      nextCursor: isTailPage(state.page) ? null : state.page.nextCursor,
    };
    if (isTailPage(state.page)) {
      state.accumulator.enqueue(mutations);
    } else {
      state.pendingMetadata = true;
    }
    if (!mutations.length && !state.pendingMetadata) {
      return state.inFlight || undefined;
    }
    this.pumpTranscriptLane(state);
    return state.inFlight || undefined;
  }

  enqueueTranscriptMutations(args: {
    owner: AssistantWorkspaceOwner;
    page: AssistantWorkspaceTranscriptPage;
    mutations: readonly AssistantWorkspaceTranscriptMutation[];
  }) {
    if (!this.isActive(args.owner)) return this.drop(args.owner);
    const state = this.transcriptLane(args.owner);
    state.page = args.page;
    state.accumulator.enqueue(args.mutations);
    this.pumpTranscriptLane(state);
    return state.inFlight || undefined;
  }

  acknowledge(ack: AssistantWorkspacePublicationAck) {
    const publication = this.publications.get(ack.publicationId);
    if (!publication) return false;
    const terminal =
      ack.outcome === "rejected" || ack.stage === "render-complete";
    if (!terminal) return true;
    this.publications.delete(publication.publicationId);
    if (publication.publicationKind !== "transcript") return true;
    if (publication.owner.ownerKey === null) return true;
    const state = this.transcripts.get(ownerIdentity(publication.owner));
    if (!state || state.inFlight?.publicationId !== publication.publicationId) {
      return true;
    }
    state.inFlight = null;
    if (!this.isActive(state.owner)) {
      state.accumulator.drain();
      this.replacePendingSnapshots(state, []);
      state.pendingMetadata = false;
      return true;
    }
    if (
      ack.outcome === "rejected" &&
      (ack.reason === "old-owner" ||
        ack.reason === "gap" ||
        ack.reason === "render-failed" ||
        ack.reason === "stale" ||
        ack.reason === "superseded")
    ) {
      if (ack.reason === "gap" || ack.reason === "render-failed") {
        this.requestRebase(state, ack.reason);
      } else {
        state.accumulator.drain();
        state.pendingMetadata = false;
        this.pumpTranscriptLane(state);
      }
      return true;
    }
    if (ack.outcome === "rejected") {
      state.accumulator.drain();
      state.pendingMetadata = false;
      this.pumpTranscriptLane(state);
      return true;
    }
    this.pumpTranscriptLane(state);
    return true;
  }

  waitForPostedPublication(publicationId: string) {
    const posted = this.publications.get(publicationId);
    if (posted) return Promise.resolve(posted);
    const prepared = [...this.transcripts.values()].some((state) =>
      state.pendingSnapshots.some(
        (publication) => publication.publicationId === publicationId,
      ),
    );
    if (!prepared) return Promise.resolve(undefined);
    return new Promise<AssistantWorkspacePublication | undefined>((resolve) => {
      const waiters =
        this.publicationPostWaiters.get(publicationId) ||
        new Set<
          (publication: AssistantWorkspacePublication | undefined) => void
        >();
      waiters.add(resolve);
      this.publicationPostWaiters.set(publicationId, waiters);
    });
  }

  reset() {
    for (const state of this.transcripts.values()) {
      state.accumulator.drain();
      this.transcriptProjection.clear(state.owner);
    }
    for (const publicationId of this.publicationPostWaiters.keys()) {
      this.settlePublicationPost(publicationId, undefined);
    }
    this.publications.clear();
    this.transcripts.clear();
    this.regionSignatures.clear();
  }

  private settlePublicationPost(
    publicationId: string,
    publication: AssistantWorkspacePublication | undefined,
  ) {
    const waiters = this.publicationPostWaiters.get(publicationId);
    if (!waiters) return;
    this.publicationPostWaiters.delete(publicationId);
    for (const resolve of waiters) {
      resolve(publication);
    }
  }

  private replacePendingSnapshots(
    state: TranscriptState,
    publications: PreparedPublication[],
  ) {
    const retained = new Set(
      publications.map((publication) => publication.publicationId),
    );
    for (const pending of state.pendingSnapshots) {
      if (!retained.has(pending.publicationId)) {
        this.settlePublicationPost(pending.publicationId, undefined);
      }
    }
    state.pendingSnapshots = publications;
  }

  clearOwner(owner: AssistantWorkspaceOwner) {
    const key = ownerIdentity(owner);
    const regionPrefix = `${key}\n`;
    const state = this.transcripts.get(key);
    if (state) {
      if (state.inFlight) {
        this.publications.delete(state.inFlight.publicationId);
        this.settlePublicationPost(state.inFlight.publicationId, undefined);
      }
      this.replacePendingSnapshots(state, []);
      state.accumulator.drain();
    }
    for (const [publicationId, publication] of this.publications) {
      if (
        publication.owner.source === owner.source &&
        publication.owner.ownerKey === owner.ownerKey
      ) {
        this.publications.delete(publicationId);
        this.settlePublicationPost(publicationId, undefined);
      }
    }
    for (const key of this.regionRevisions.keys()) {
      if (key.startsWith(regionPrefix)) this.regionRevisions.delete(key);
    }
    for (const key of this.regionSignatures.keys()) {
      if (key.startsWith(regionPrefix)) this.regionSignatures.delete(key);
    }
    this.transcripts.delete(key);
    this.transcriptProjection.clear(owner);
  }

  private transcriptLane(owner: AssistantWorkspaceOwner) {
    const key = ownerIdentity(owner);
    let state = this.transcripts.get(key);
    if (!state) {
      state = {
        owner,
        page: null,
        transcriptRevision: 0,
        accumulator: new AssistantWorkspaceTranscriptAccumulator(),
        inFlight: null,
        pendingSnapshots: [],
        pendingMetadata: false,
        rebasePending: false,
      };
      this.transcripts.set(key, state);
    }
    return state;
  }

  private pumpTranscriptLane(state: TranscriptState) {
    if (state.rebasePending) return undefined;
    if (state.inFlight) return state.inFlight;
    while (state.pendingSnapshots.length) {
      const pendingSnapshot = state.pendingSnapshots[0];
      let posted;
      try {
        posted = this.postPrepared(pendingSnapshot);
      } catch {
        state.pendingSnapshots.shift();
        this.settlePublicationPost(pendingSnapshot.publicationId, undefined);
        appendRuntimeLog({
          level: "error",
          scope: "system",
          component: "assistant-workspace",
          stage: "transcript-snapshot-rejected",
          message: "Transcript snapshot rejected",
          details: {
            publicationId: pendingSnapshot.publicationId,
            source: state.owner.source,
            ownerKey: state.owner.ownerKey,
          },
        });
        continue;
      }
      if (!posted) return undefined;
      state.pendingSnapshots.shift();
      state.inFlight = posted;
      return posted;
    }
    return this.flush(state);
  }

  private flush(state: TranscriptState) {
    if (!state.page) return undefined;
    if (state.accumulator.overflowedState) {
      this.requestRebase(state, "overflow");
      return undefined;
    }
    const mutations = state.accumulator.read();
    if (!mutations.length && !state.pendingMetadata) return undefined;
    const baseTranscriptRevision = state.transcriptRevision;
    const transcriptRevision = baseTranscriptRevision + 1;
    const publication = this.publish({
      owner: state.owner,
      publicationKind: "transcript",
      publicationForm: "delta",
      publicationCause: "steady-state",
      payload: {
        page: transcriptPageMetadata(state.page),
        baseTranscriptRevision,
        transcriptRevision,
        mutations,
      },
    });
    if (!publication) return undefined;
    state.accumulator.drain();
    state.pendingMetadata = false;
    state.transcriptRevision = transcriptRevision;
    state.inFlight = publication;
    return publication;
  }

  private requestRebase(
    state: TranscriptState,
    reason: "gap" | "overflow" | "render-failed",
  ) {
    if (state.rebasePending) return;
    state.rebasePending = true;
    state.accumulator.drain();
    state.pendingMetadata = false;
    this.replacePendingSnapshots(state, []);
    void this.options.onTranscriptRebaseRequired?.({
      owner: state.owner,
      pageKey: state.page?.pageKey || `${state.owner.ownerKey}\ntail:80`,
      reason,
    });
  }

  private postPrepared(prepared: PreparedPublication) {
    // Independent regions may be sent while a prepared transcript waits for its ACK slot.
    const publication: AssistantWorkspacePublication = {
      ...prepared,
      deliverySequence: ++this.deliverySequence,
    };
    if (isWorkspacePublicationWireAssertAvailable()) {
      assertAssistantWorkspacePublication(publication);
    }
    if (!this.options.post(publication)) return undefined;
    this.publications.set(publication.publicationId, publication);
    this.settlePublicationPost(publication.publicationId, publication);
    return publication;
  }

  private publish(
    args: Omit<
      AssistantWorkspacePublication,
      "schema" | "publicationId" | "regionRevision" | "deliverySequence"
    >,
  ): AssistantWorkspacePublication | undefined {
    return this.postPrepared(this.createPublication(args));
  }

  private createPublication(
    args: Omit<
      AssistantWorkspacePublication,
      "schema" | "publicationId" | "regionRevision" | "deliverySequence"
    >,
  ): PreparedPublication {
    const regionKey = `${args.owner.source}\n${args.owner.ownerKey}\n${args.publicationKind}`;
    const regionRevision = (this.regionRevisions.get(regionKey) || 0) + 1;
    this.regionRevisions.set(regionKey, regionRevision);
    this.publicationSequence += 1;
    return {
      schema: ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA,
      publicationId: `${this.options.scopeKey}-publication-${this.publicationSequence}`,
      regionRevision,
      ...args,
    } as PreparedPublication;
  }

  private isActive(owner: AssistantWorkspaceOwner) {
    const active = this.options.getActiveOwner(owner.source);
    return active?.ownerKey === owner.ownerKey;
  }

  private drop(owner: AssistantWorkspaceOwner) {
    this.options.onDroppedBeforeBuild?.(owner);
    return undefined;
  }
}

function ownerIdentity(owner: AssistantWorkspaceOwner) {
  return `${owner.source}\n${owner.ownerKey}`;
}

function isPiOwner(owner: AssistantWorkspaceOwner) {
  return (
    owner.source === "pi-conversations" || owner.source === "pi-skill-runs"
  );
}

function isTailPage(page: AssistantWorkspaceTranscriptPage) {
  return /\ntail:\d+$/.test(page.pageKey);
}
