import {
  projectAssistantWorkspacePanel,
  statusTone,
} from "./assistantPanelModel.js";
import { adoptPanelRegions, managedMount } from "./assistantPanelRenderer.js";
import { renderSidebarMarkdown } from "./markdownParser.js";
import {
  applyAssistantTranscriptEffects,
  applyAssistantTranscriptEffectsExact,
  renderAssistantTranscript,
  resetAssistantTranscriptVirtualState,
} from "./assistantTranscriptRenderer.js";
import {
  createChromePanelRenderer,
  renderStaticChrome,
  renderTranscriptRegion,
  renderTranscriptRegionReset,
} from "./components/chromeRenderer";
import { createRegionCollapseController } from "./assistantRegionCollapse";
import {
  ASSISTANT_WORKSPACE_ACP_CHILD_BRIDGE_KEY,
  ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS,
  ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS,
  ASSISTANT_WORKSPACE_MESSAGE_TYPES,
  ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS,
  ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA,
  ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS,
  ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS,
  assistantWorkspacePublicationPayloadKeys,
  isAssistantReplySubmission,
} from "../shared/assistantWireContract.js";
import { parseAssistantPendingInteraction } from "../shared/assistantInteractionContract.js";

function text(value) {
  return String(value || "").trim();
}

// The transcript kind carries snapshot/delta forms instead of region keys;
// every other kind is keyed in the shared payload key map.
const publicationKinds = new Set([
  ...Object.keys(ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS),
  "transcript",
]);
const forbiddenWireFields = ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS;

const publicationEnvelopeKeys = ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS;

const transcriptSnapshotKeys = ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS;

const transcriptDeltaKeys = ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS;

const publicationPayloadKeys = ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS;

const optionalPublicationPayloadKeys =
  ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS;

const permissionRequestKeys = ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS;

// Re-exported aggregate kept for compatibility with existing consumers
// (tests); every entry aliases the shared wire contract constants.
const wireFieldRegistry = Object.freeze({
  envelopeKeys: publicationEnvelopeKeys,
  payloadKeysByKind: publicationPayloadKeys,
  transcriptSnapshotKeys: transcriptSnapshotKeys,
  transcriptDeltaKeys: transcriptDeltaKeys,
  permissionRequestKeys: permissionRequestKeys,
  forbiddenWireFields: forbiddenWireFields,
});

function hasExactKeys(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  const expected = keys.slice().sort();
  return (
    actual.length === expected.length &&
    actual.every(function (key, index) {
      return key === expected[index];
    })
  );
}

// Required keys must all be present; declared optional keys may be present.
function hasPayloadKeys(value, kind) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const required = publicationPayloadKeys[kind] || [];
  const optional = optionalPublicationPayloadKeys[kind] || [];
  const allowed = required.concat(optional);
  const actual = Object.keys(value);
  return (
    required.every(function (key) {
      return actual.indexOf(key) >= 0;
    }) &&
    actual.every(function (key) {
      return allowed.indexOf(key) >= 0;
    })
  );
}

function hasForbiddenWireField(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(hasForbiddenWireField);
  return Object.keys(value).some(function (key) {
    return forbiddenWireFields.has(key) || hasForbiddenWireField(value[key]);
  });
}

function validPublicationPayload(publication) {
  const payload = publication && publication.payload;
  if (publication.publicationKind === "transcript") {
    return publication.publicationForm === "snapshot"
      ? hasExactKeys(payload, transcriptSnapshotKeys)
      : hasExactKeys(payload, transcriptDeltaKeys);
  }
  if (
    !hasPayloadKeys(payload, publication.publicationKind) ||
    Object.keys(payload || {}).some(function (key) {
      return !assistantWorkspacePublicationPayloadKeys(
        publication.publicationKind,
        payload,
      ).includes(key);
    })
  ) {
    return false;
  }
  if (publication.publicationKind === "permission" && payload.request) {
    const request = payload.request;
    return (
      hasExactKeys(request, permissionRequestKeys) &&
      (request.approvalKind === "acp-tool" ||
        request.approvalKind === "zotero-write" ||
        request.approvalKind === "pi-tool") &&
      hasExactKeys(request.tool, ["title", "callId"]) &&
      hasExactKeys(request.review, ["requestedAt", "command", "preview"]) &&
      Array.isArray(request.options) &&
      request.options.every(function (option) {
        return hasExactKeys(option, ["optionId", "label", "description"]);
      })
    );
  }
  if (publication.publicationKind === "owner-control") {
    return (
      hasExactKeys(payload.hint, ["kind", "message"]) &&
      (payload.replySubmission === null ||
        isAssistantReplySubmission(payload.replySubmission)) &&
      (payload.interaction === null ||
        Boolean(parseAssistantPendingInteraction(payload.interaction))) &&
      [
        "hidden",
        "auth",
        "running",
        "repairing",
        "waiting_user",
        "completed",
        "canceled",
        "disconnected",
        "error",
        "notice",
      ].includes(payload.hint.kind)
    );
  }
  if (publication.publicationKind === "composer") {
    return (
      hasExactKeys(payload.reply, ["status"]) &&
      (payload.runtimeOptions === null ||
        (hasExactKeys(payload.runtimeOptions, [
          "mode",
          "model",
          "reasoningEffort",
        ]) &&
          [
            payload.runtimeOptions.mode,
            payload.runtimeOptions.model,
            payload.runtimeOptions.reasoningEffort,
          ].every(function (group) {
            return hasExactKeys(group, [
              "selectedOptionId",
              "options",
              "enabled",
            ]);
          })))
    );
  }
  if (publication.publicationKind === "owner-details") {
    return (
      (payload.status === "ready" || payload.status === "failed") &&
      Array.isArray(payload.sections) &&
      payload.sections.every(function (section) {
        return (
          hasExactKeys(section, ["sectionId", "collapsed", "items"]) &&
          Array.isArray(section.items) &&
          section.items.every(function (item) {
            return hasExactKeys(item, ["fieldId", "value", "format"]);
          })
        );
      }) &&
      Array.isArray(payload.actions)
    );
  }
  return true;
}

function validPublicationEnvelope(publication, source) {
  if (
    !hasExactKeys(publication, publicationEnvelopeKeys) ||
    publication.schema !== ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA ||
    !text(publication.publicationId) ||
    !publicationKinds.has(publication.publicationKind) ||
    !Number.isInteger(publication.regionRevision) ||
    publication.regionRevision <= 0 ||
    !Number.isInteger(publication.deliverySequence) ||
    publication.deliverySequence <= 0 ||
    hasForbiddenWireField(publication) ||
    !validPublicationPayload(publication)
  ) {
    return false;
  }
  const owner = publication.owner;
  if (
    !owner ||
    owner.source !== source ||
    (owner.ownerKey !== null && !text(owner.ownerKey))
  ) {
    return false;
  }
  if (owner.ownerKey === null) {
    if (!hasExactKeys(owner, ["source", "ownerKey"])) return false;
    return (
      (publication.publicationKind === "owner-navigation" &&
        publication.publicationForm === "region") ||
      (publication.publicationKind === "service-status" &&
        publication.publicationForm === "region") ||
      (publication.publicationKind === "transcript" &&
        publication.publicationForm === "snapshot" &&
        publication.payload &&
        publication.payload.status === "idle" &&
        publication.payload.owner === null)
    );
  }
  if (
    source === "acp-chat" &&
    (!hasExactKeys(owner, [
      "source",
      "ownerKey",
      "backendId",
      "conversationId",
    ]) ||
      owner.ownerKey !==
        text(owner.backendId) + "\n" + text(owner.conversationId))
  ) {
    return false;
  }
  if (
    source === "acp-skills" &&
    (!hasExactKeys(owner, ["source", "ownerKey", "requestId"]) ||
      owner.ownerKey !== text(owner.requestId))
  ) {
    return false;
  }
  if (
    source === "skillrunner" &&
    (!hasExactKeys(owner, ["source", "ownerKey", "requestId", "runKey"]) ||
      !text(owner.runKey) ||
      owner.ownerKey !== (text(owner.requestId) || text(owner.runKey)))
  ) {
    return false;
  }
  if (
    source === "pi-conversations" &&
    (!hasExactKeys(owner, ["source", "ownerKey", "conversationId"]) ||
      !text(owner.conversationId) ||
      owner.ownerKey !== text(owner.conversationId))
  ) {
    return false;
  }
  if (
    source === "pi-skill-runs" &&
    (!hasExactKeys(owner, ["source", "ownerKey", "requestId"]) ||
      !text(owner.requestId) ||
      owner.ownerKey !== text(owner.requestId))
  ) {
    return false;
  }
  return publication.publicationKind === "transcript"
    ? publication.publicationForm === "snapshot" ||
        publication.publicationForm === "delta"
    : publication.publicationForm === "region";
}

function emptyTranscript(owner) {
  return {
    owner: owner || null,
    status: owner ? "loading" : "idle",
    error: null,
    page: null,
    transcriptRevision: 0,
  };
}

function emptySelection(owner) {
  return {
    owner: owner || null,
    phase: owner ? "loading" : "idle",
    control: null,
    messageCounts: null,
    transcript: emptyTranscript(owner),
    plan: null,
    permission: null,
    composer: null,
    presentation: null,
    details: null,
  };
}

function transcriptPhase(transcript) {
  const status = text(transcript && transcript.status);
  return status === "ready" || status === "failed" || status === "loading"
    ? status
    : "idle";
}

function ownerMatches(owner, source, ownerKey) {
  return (
    owner &&
    typeof owner === "object" &&
    owner.source === source &&
    text(owner.ownerKey) === text(ownerKey)
  );
}

const regionStateKeys = {
  "owner-control": "control",
  "message-counts": "messageCounts",
  "owner-navigation": "ownerNavigation",
  "service-status": "services",
  transcript: "transcript",
  plan: "plan",
  permission: "permission",
  composer: "composer",
  "owner-presentation": "presentation",
  "owner-details": "details",
};

function readStateRegion(snapshot, kind) {
  const key = regionStateKeys[kind];
  if (!key || !snapshot || typeof snapshot !== "object") return null;
  if (kind === "owner-navigation") {
    return snapshot.navigation && typeof snapshot.navigation === "object"
      ? snapshot.navigation
      : null;
  }
  if (kind === "service-status") {
    return snapshot.services && typeof snapshot.services === "object"
      ? snapshot.services
      : null;
  }
  const selection =
    snapshot.selection && typeof snapshot.selection === "object"
      ? snapshot.selection
      : null;
  return selection && selection[key] && typeof selection[key] === "object"
    ? selection[key]
    : null;
}

function readRegion(snapshot, source, ownerKey) {
  const region = readStateRegion(snapshot, "transcript");
  if (!region) return null;
  if (region.status === "idle") return ownerKey ? null : region;
  return ownerMatches(region.owner, source, ownerKey) ? region : null;
}

function rendererPage(region) {
  const page =
    region && region.status === "ready" && region.page ? region.page : null;
  if (!page || !Array.isArray(page.items)) return null;
  return {
    ownerKey: text(region.owner && region.owner.ownerKey),
    pageKey: text(page.pageKey),
    startCursor: Math.max(0, Number(page.startCursor) || 0),
    limit: Math.max(1, Number(page.limit) || 80),
    totalVisibleItemCount: Math.max(0, Number(page.totalVisibleItemCount) || 0),
    previousCursor:
      typeof page.previousCursor === "number" ? page.previousCursor : null,
    nextCursor: typeof page.nextCursor === "number" ? page.nextCursor : null,
    sourceEventSeq: Math.max(0, Number(page.sourceEventSeq) || 0),
    transcriptRevision: Math.max(0, Number(region.transcriptRevision) || 0),
    items: page.items,
  };
}

function errorMessage(region) {
  return text(region && region.error && region.error.message);
}

function transcriptStateSignature(ownerKey, kind, message) {
  return [text(ownerKey), text(kind), text(message)].join("\u001f");
}

function createPageRequest(owner, cursor, limit) {
  if (!owner || typeof owner !== "object" || !text(owner.ownerKey)) {
    return null;
  }
  let canonicalOwner = null;
  if (
    owner.source === "acp-chat" &&
    text(owner.backendId) &&
    text(owner.conversationId) &&
    text(owner.ownerKey) ===
      text(owner.backendId) + "\n" + text(owner.conversationId)
  ) {
    canonicalOwner = {
      source: "acp-chat",
      ownerKey: text(owner.ownerKey),
      backendId: text(owner.backendId),
      conversationId: text(owner.conversationId),
    };
  } else if (
    owner.source === "acp-skills" &&
    text(owner.requestId) &&
    text(owner.ownerKey) === text(owner.requestId)
  ) {
    canonicalOwner = {
      source: "acp-skills",
      ownerKey: text(owner.ownerKey),
      requestId: text(owner.requestId),
    };
  } else if (
    owner.source === "pi-conversations" &&
    text(owner.conversationId) &&
    text(owner.ownerKey) === text(owner.conversationId)
  ) {
    canonicalOwner = {
      source: "pi-conversations",
      ownerKey: text(owner.ownerKey),
      conversationId: text(owner.conversationId),
    };
  } else if (
    owner.source === "pi-skill-runs" &&
    text(owner.requestId) &&
    text(owner.ownerKey) === text(owner.requestId)
  ) {
    canonicalOwner = {
      source: "pi-skill-runs",
      ownerKey: text(owner.ownerKey),
      requestId: text(owner.requestId),
    };
  } else if (
    owner.source === "skillrunner" &&
    text(owner.runKey) &&
    text(owner.ownerKey) === (text(owner.requestId) || text(owner.runKey))
  ) {
    canonicalOwner = {
      source: "skillrunner",
      ownerKey: text(owner.ownerKey),
      requestId: text(owner.requestId) || null,
      runKey: text(owner.runKey),
    };
  }
  if (!canonicalOwner) return null;
  const numericCursor = Number(cursor);
  const numericLimit = Number(limit);
  return {
    owner: canonicalOwner,
    request: {
      cursor:
        cursor === null || cursor === undefined
          ? null
          : Number.isFinite(numericCursor)
            ? Math.max(0, Math.floor(numericCursor))
            : null,
      limit: Number.isFinite(numericLimit)
        ? Math.max(1, Math.floor(numericLimit))
        : 80,
    },
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createPageModel(page) {
  const items = page && Array.isArray(page.items) ? page.items : [];
  const itemsById = new Map();
  const itemOrder = [];
  items.forEach(function (item) {
    const itemId = text(item && item.itemId);
    if (!itemId || itemsById.has(itemId)) return;
    itemsById.set(itemId, item);
    itemOrder.push(itemId);
  });
  return { page: page || null, itemsById, itemOrder };
}

function validatePageMetadata(page) {
  if (!page || typeof page !== "object" || !text(page.pageKey)) return null;
  const startCursor = Number(page.startCursor);
  const limit = Number(page.limit);
  const totalVisibleItemCount = Number(page.totalVisibleItemCount);
  const sourceEventSeq = Number(page.sourceEventSeq);
  if (
    !Number.isInteger(startCursor) ||
    startCursor < 0 ||
    !Number.isInteger(limit) ||
    limit <= 0 ||
    !Number.isInteger(totalVisibleItemCount) ||
    totalVisibleItemCount < 0 ||
    !Number.isInteger(sourceEventSeq) ||
    sourceEventSeq < 0
  ) {
    return null;
  }
  return {
    pageKey: text(page.pageKey),
    startCursor,
    limit,
    totalVisibleItemCount,
    previousCursor:
      typeof page.previousCursor === "number" ? page.previousCursor : null,
    nextCursor: typeof page.nextCursor === "number" ? page.nextCursor : null,
    sourceEventSeq,
  };
}

function isTailPageKey(pageKey) {
  return /\ntail:\d+$/.test(text(pageKey));
}

function planMutationBatch(model, mutations) {
  if (!model || !model.page || !Array.isArray(mutations)) return null;
  const knownItemIds = new Set(model.itemOrder);
  const replacements = new Map();
  const appendedItemIds = [];
  const deletedItemIds = new Set();
  const affectedItemIds = new Set();

  function currentItem(itemId) {
    return replacements.has(itemId)
      ? replacements.get(itemId)
      : model.itemsById.get(itemId);
  }

  for (const mutation of mutations) {
    if (!mutation || typeof mutation !== "object") return null;
    if (mutation.op === "upsert_item") {
      const item = mutation.item;
      const itemId = text(item && item.itemId);
      if (!itemId || !text(item && item.itemKind)) return null;
      if (!knownItemIds.has(itemId)) {
        knownItemIds.add(itemId);
        appendedItemIds.push(itemId);
      }
      deletedItemIds.delete(itemId);
      replacements.set(itemId, clone(item));
      affectedItemIds.add(itemId);
      continue;
    }
    const itemId = text(mutation.itemId);
    if (!itemId || !knownItemIds.has(itemId) || deletedItemIds.has(itemId)) {
      return null;
    }
    const item = currentItem(itemId);
    if (!item) return null;
    if (mutation.op === "append_text") {
      if (
        (item.itemKind !== "message" && item.itemKind !== "thought") ||
        typeof mutation.text !== "string"
      ) {
        return null;
      }
      replacements.set(
        itemId,
        Object.assign({}, item, {
          text: String(item.text || "") + mutation.text,
        }),
      );
      affectedItemIds.add(itemId);
    } else if (mutation.op === "patch_item") {
      if (
        !mutation.patch ||
        typeof mutation.patch !== "object" ||
        Object.prototype.hasOwnProperty.call(mutation.patch, "itemId") ||
        Object.prototype.hasOwnProperty.call(mutation.patch, "itemKind")
      ) {
        return null;
      }
      replacements.set(itemId, Object.assign({}, item, clone(mutation.patch)));
      affectedItemIds.add(itemId);
    } else if (mutation.op === "delete_item") {
      deletedItemIds.add(itemId);
      replacements.delete(itemId);
      affectedItemIds.delete(itemId);
    } else {
      return null;
    }
  }

  return {
    replacements,
    appendedItemIds,
    deletedItemIds,
    affectedItemIds,
  };
}

function commitMutationBatch(page, model, pageMetadata, transaction) {
  const startAdvance = pageMetadata.startCursor - Number(page.startCursor);
  if (startAdvance < 0) return null;
  let order = model.itemOrder
    .filter(function (itemId) {
      return !transaction.deletedItemIds.has(itemId);
    })
    .concat(transaction.appendedItemIds);
  if (startAdvance > order.length) return null;
  if (startAdvance > 0) order = order.slice(startAdvance);
  if (order.length > pageMetadata.limit) {
    order = order.slice(order.length - pageMetadata.limit);
  }
  const expectedLength = Math.min(
    pageMetadata.limit,
    Math.max(0, pageMetadata.totalVisibleItemCount - pageMetadata.startCursor),
  );
  if (order.length !== expectedLength) return null;
  const items = [];
  for (const itemId of order) {
    const item = transaction.replacements.has(itemId)
      ? transaction.replacements.get(itemId)
      : model.itemsById.get(itemId);
    if (!item) return null;
    items.push(item);
  }
  const affectedItems = [];
  transaction.affectedItemIds.forEach(function (itemId) {
    if (order.indexOf(itemId) < 0) return;
    const item = transaction.replacements.has(itemId)
      ? transaction.replacements.get(itemId)
      : model.itemsById.get(itemId);
    if (item) affectedItems.push(item);
  });
  return {
    items,
    affectedItems,
    evictedItemIds: model.itemOrder.filter(function (itemId) {
      return (
        order.indexOf(itemId) < 0 && !transaction.deletedItemIds.has(itemId)
      );
    }),
  };
}

function createReceiver(options) {
  const source = options && options.source;
  const revisions = new Map();
  const terminalResults = new Map();
  let deliverySequence = 0;
  let activeOwnerKey = "";
  let selectedPageModel = createPageModel(null);
  function rememberTerminal(publicationId, result) {
    if (terminalResults.has(publicationId)) return;
    terminalResults.delete(publicationId);
    terminalResults.set(publicationId, {
      accepted: result.accepted,
      reason: result.reason,
    });
    while (terminalResults.size > 512) {
      terminalResults.delete(terminalResults.keys().next().value);
    }
  }
  function rejected(publication, reason, snapshot) {
    const result = {
      accepted: false,
      reason,
      snapshot,
    };
    const publicationId = text(publication && publication.publicationId);
    if (publicationId) rememberTerminal(publicationId, result);
    return result;
  }
  function plan(snapshot, publication, currentOwnerKey) {
    const publicationId = text(publication && publication.publicationId);
    const previousTerminal = terminalResults.get(publicationId);
    if (publicationId && previousTerminal) {
      return Object.assign({}, previousTerminal, {
        snapshot,
        duplicate: true,
        effect: { kind: "none" },
      });
    }
    const bootstrapSnapshot =
      publication &&
      publication.publicationKind === "transcript" &&
      publication.publicationForm === "snapshot" &&
      !text(currentOwnerKey) &&
      ((publication.owner &&
        publication.owner.source === source &&
        publication.owner.ownerKey === null &&
        publication.payload &&
        publication.payload.status === "idle" &&
        publication.payload.owner === null) ||
        ownerMatches(
          publication.payload && publication.payload.owner,
          source,
          publication.owner && publication.owner.ownerKey,
        ));
    const unownedNavigation =
      publication &&
      publication.publicationKind === "owner-navigation" &&
      publication.publicationForm === "region" &&
      publication.owner &&
      publication.owner.source === source &&
      publication.owner.ownerKey === null;
    const unownedService =
      publication &&
      publication.publicationKind === "service-status" &&
      publication.publicationForm === "region" &&
      publication.owner &&
      publication.owner.source === source &&
      publication.owner.ownerKey === null;
    if (
      !validPublicationEnvelope(publication, source) ||
      (!bootstrapSnapshot &&
        !unownedNavigation &&
        !unownedService &&
        !ownerMatches(publication.owner, source, currentOwnerKey))
    ) {
      return rejected(
        publication,
        publication && publication.owner ? "old-owner" : "invalid",
        snapshot,
      );
    }
    const sequence = Math.max(0, Number(publication.deliverySequence) || 0);
    if (sequence <= deliverySequence) {
      return rejected(publication, "superseded", snapshot);
    }
    const navigationOwner =
      unownedNavigation &&
      publication.payload &&
      publication.payload.selectedOwner &&
      publication.payload.selectedOwner.source === source
        ? publication.payload.selectedOwner
        : null;
    const nextOwnerKey = unownedNavigation
      ? text(navigationOwner && navigationOwner.ownerKey)
      : unownedService
        ? activeOwnerKey
        : text(publication.owner.ownerKey);
    const ownerChanged = !unownedService && activeOwnerKey !== nextOwnerKey;
    const revisionKey = nextOwnerKey + "\n" + publication.publicationKind;
    const revision = Math.max(0, Number(publication.regionRevision) || 0);
    const previousRevision = ownerChanged ? 0 : revisions.get(revisionKey) || 0;
    if (revision <= previousRevision) {
      return rejected(publication, "stale", snapshot);
    }
    const next = Object.assign(
      {
        source,
        navigation: {
          selectedOwner: null,
          selectedGroupId: null,
          groups: [],
          entries: [],
          canCreateOwner: false,
        },
        services: { items: [] },
        selection: emptySelection(null),
      },
      snapshot || {},
    );
    if (ownerChanged) {
      next.selection = emptySelection(
        navigationOwner ||
          (publication.owner && publication.owner.ownerKey !== null
            ? clone(publication.owner)
            : null),
      );
    }
    let effect = { kind: "region" };
    let nextPageModel = ownerChanged
      ? createPageModel(null)
      : selectedPageModel;
    if (publication.publicationKind === "transcript") {
      const current = readStateRegion(next, "transcript");
      if (publication.publicationForm === "snapshot") {
        if (
          publication.payload &&
          publication.payload.status !== "idle" &&
          !ownerMatches(
            publication.payload.owner,
            source,
            publication.owner && publication.owner.ownerKey,
          )
        ) {
          return rejected(publication, "invalid", snapshot);
        }
        const transcript = clone(publication.payload);
        if (
          publication.publicationCause === "page-request" &&
          transcript.status === "ready" &&
          transcript.page &&
          current &&
          current.status === "ready" &&
          current.page
        ) {
          effect = { kind: "cache-page", region: transcript };
        } else {
          next.selection = Object.assign({}, next.selection, {
            owner: transcript.owner || next.selection.owner,
            phase: transcriptPhase(transcript),
            transcript,
          });
          nextPageModel = createPageModel(transcript.page);
          effect = { kind: "snapshot" };
        }
      } else if (publication.publicationForm === "delta") {
        const payload = publication.payload || {};
        if (
          !current ||
          current.status !== "ready" ||
          !current.page ||
          Number(current.transcriptRevision) !==
            Number(payload.baseTranscriptRevision)
        ) {
          return rejected(publication, "gap", snapshot);
        }
        const pageMetadata = validatePageMetadata(payload.page);
        if (!pageMetadata) {
          return rejected(publication, "invalid", snapshot);
        }
        const samePageKey =
          text(current.page.pageKey) === text(pageMetadata.pageKey);
        const onSelectedPage =
          samePageKey &&
          (isTailPageKey(pageMetadata.pageKey) ||
            Number(current.page.startCursor) === pageMetadata.startCursor);
        const currentPageModel =
          nextPageModel.page === current.page
            ? nextPageModel
            : createPageModel(current.page);
        const transaction = onSelectedPage
          ? planMutationBatch(currentPageModel, payload.mutations)
          : null;
        const applied =
          onSelectedPage && transaction
            ? commitMutationBatch(
                current.page,
                currentPageModel,
                pageMetadata,
                transaction,
              )
            : null;
        if (onSelectedPage && !applied) {
          return rejected(publication, "gap", snapshot);
        }
        const nextPage = onSelectedPage
          ? Object.assign({}, current.page, pageMetadata, {
              items: applied.items,
            })
          : Object.assign({}, current.page, {
              totalVisibleItemCount: pageMetadata.totalVisibleItemCount,
              sourceEventSeq: pageMetadata.sourceEventSeq,
            });
        const transcript = Object.assign({}, current, {
          transcriptRevision: Number(payload.transcriptRevision) || 0,
          page: nextPage,
        });
        next.selection = Object.assign({}, next.selection, {
          phase: transcriptPhase(transcript),
          transcript,
        });
        nextPageModel = createPageModel(nextPage);
        effect = {
          kind: "mutations",
          onSelectedPage,
          mutations: onSelectedPage ? (payload.mutations || []).map(clone) : [],
          affectedItems: applied ? applied.affectedItems : [],
          pageItems: applied ? applied.items : [],
          evictedItemIds: applied ? applied.evictedItemIds : [],
        };
      } else {
        return rejected(publication, "invalid", snapshot);
      }
    } else {
      const regionKey = regionStateKeys[publication.publicationKind];
      if (!regionKey) {
        return rejected(publication, "invalid", snapshot);
      }
      if (publication.publicationKind === "owner-navigation") {
        next.navigation = clone(publication.payload || {});
      } else if (publication.publicationKind === "service-status") {
        next.services = clone(publication.payload || {});
      } else {
        next.selection = Object.assign({}, next.selection, {
          [regionKey]: clone(publication.payload || {}),
        });
      }
    }
    if (publication.publicationKind === "owner-navigation") {
      next.selection = Object.assign({}, next.selection, {
        owner: navigationOwner ? clone(navigationOwner) : null,
      });
    } else if (publication.owner.ownerKey !== null) {
      next.selection = Object.assign({}, next.selection, {
        owner: clone(publication.owner),
      });
    }
    const result = {
      accepted: true,
      reason: null,
      snapshot: next,
      publicationKind: publication.publicationKind,
      ownerChanged,
      effect,
      commit: function () {
        if (ownerChanged) revisions.clear();
        activeOwnerKey = nextOwnerKey;
        deliverySequence = sequence;
        revisions.set(revisionKey, revision);
        selectedPageModel = nextPageModel;
        rememberTerminal(publicationId, result);
      },
    };
    return result;
  }
  return {
    complete: function (publicationId, outcome, reason) {
      const id = text(publicationId);
      if (!id) return;
      rememberTerminal(id, {
        accepted: outcome === "accepted",
        reason: reason || null,
      });
    },
    plan,
    apply: function (snapshot, publication, currentOwnerKey) {
      const result = plan(snapshot, publication, currentOwnerKey);
      if (result.accepted && typeof result.commit === "function") {
        result.commit();
        delete result.commit;
      }
      return result;
    },
  };
}

function createClient(options) {
  const receiver = createReceiver({ source: options && options.source });
  function normalizedRenderOutcome(value) {
    if (value && typeof value === "object" && typeof value.ok === "boolean") {
      return {
        ok: value.ok,
        failure:
          value.failure && typeof value.failure === "object"
            ? value.failure
            : null,
      };
    }
    return { ok: value !== false, failure: null };
  }
  return {
    apply: function (publication) {
      const snapshot = options.getSnapshot() || {};
      const result = receiver.plan(
        snapshot,
        publication,
        options.getOwnerKey(snapshot),
      );
      options.ack(
        publication,
        "child-apply",
        result.accepted ? "accepted" : "rejected",
        result.reason,
      );
      if (!result.accepted) {
        receiver.complete(
          publication && publication.publicationId,
          "rejected",
          result.reason,
        );
        return result;
      }
      try {
        const rendered = normalizedRenderOutcome(
          options.render(result, publication),
        );
        if (!rendered.ok) {
          if (typeof options.recoverRenderFailure === "function") {
            try {
              options.recoverRenderFailure(
                result,
                publication,
                rendered.failure,
              );
            } catch (_recoveryError) {
              // The original bounded renderer failure remains authoritative.
            }
          }
          receiver.complete(
            publication && publication.publicationId,
            "rejected",
            "render-failed",
          );
          options.ack(
            publication,
            "render-complete",
            "rejected",
            "render-failed",
            rendered.failure,
          );
          return result;
        }
        options.setSnapshot(result.snapshot);
        if (typeof result.commit === "function") {
          result.commit();
          delete result.commit;
        }
        receiver.complete(
          publication && publication.publicationId,
          "accepted",
          null,
        );
        options.ack(publication, "render-complete", "accepted", null, null);
      } catch (_error) {
        if (typeof options.recoverRenderFailure === "function") {
          try {
            options.recoverRenderFailure(result, publication, null);
          } catch (_recoveryError) {
            // The bounded generic render failure remains authoritative.
          }
        }
        receiver.complete(
          publication && publication.publicationId,
          "rejected",
          "render-failed",
        );
        options.ack(
          publication,
          "render-complete",
          "rejected",
          "render-failed",
          null,
        );
      }
      return result;
    },
  };
}

function createController(options) {
  const client = createClient(options || {});
  const pendingPublications = [];
  let applying = false;

  function applyPublication(publication) {
    pendingPublications.push(publication);
    if (applying) return;
    applying = true;
    try {
      while (pendingPublications.length > 0) {
        client.apply(pendingPublications.shift());
      }
    } finally {
      applying = false;
    }
  }

  return { applyPublication };
}

const BRIDGE_KEY = ASSISTANT_WORKSPACE_ACP_CHILD_BRIDGE_KEY;

function childSource() {
  const source = text(
    (document.body && document.body.getAttribute("data-source")) ||
      (document.documentElement &&
        document.documentElement.getAttribute("data-source")),
  );
  return source === "acp-chat" ||
    source === "acp-skills" ||
    source === "skillrunner" ||
    source === "pi-conversations" ||
    source === "pi-skill-runs"
    ? source
    : "";
}

function childBridge() {
  const direct =
    window[BRIDGE_KEY] ||
    (window.wrappedJSObject && window.wrappedJSObject[BRIDGE_KEY]);
  return direct && typeof direct.sendAction === "function" ? direct : null;
}

function canonicalActionOwner(source, value) {
  const owner = value && typeof value === "object" ? value : null;
  if (!owner || owner.source !== source) return null;
  if (
    source === "acp-chat" &&
    hasExactKeys(owner, [
      "source",
      "ownerKey",
      "backendId",
      "conversationId",
    ]) &&
    text(owner.ownerKey) ===
      text(owner.backendId) + "\n" + text(owner.conversationId)
  ) {
    return clone(owner);
  }
  if (
    source === "acp-skills" &&
    hasExactKeys(owner, ["source", "ownerKey", "requestId"]) &&
    text(owner.ownerKey) === text(owner.requestId)
  ) {
    return clone(owner);
  }
  if (
    source === "skillrunner" &&
    hasExactKeys(owner, ["source", "ownerKey", "requestId", "runKey"]) &&
    text(owner.runKey) &&
    text(owner.ownerKey) === (text(owner.requestId) || text(owner.runKey))
  ) {
    return clone(owner);
  }
  if (
    source === "pi-conversations" &&
    hasExactKeys(owner, ["source", "ownerKey", "conversationId"]) &&
    text(owner.conversationId) &&
    text(owner.ownerKey) === text(owner.conversationId)
  ) {
    return clone(owner);
  }
  if (
    source === "pi-skill-runs" &&
    hasExactKeys(owner, ["source", "ownerKey", "requestId"]) &&
    text(owner.requestId) &&
    text(owner.ownerKey) === text(owner.requestId)
  ) {
    return clone(owner);
  }
  return null;
}

function applyOwnerNavigationUiTransition(ui, ownerChanged, nextOwner) {
  if (ownerChanged !== true) return false;
  ui.replyDraft = nextOwner
    ? ui.replyDraftByOwner.get(text(nextOwner.ownerKey)) || ""
    : "";
  ui.contextDrawerOpen = false;
  ui.detailsDrawerOpen = false;
  ui.permissionRequestOpen = false;
  ui.elicitationDrawer = null;
  return true;
}

function resolvePanelActionEnvelope(
  action,
  data,
  selectedOwner,
  actionRegistry,
  source,
) {
  const route =
    actionRegistry &&
    typeof actionRegistry === "object" &&
    actionRegistry[action] &&
    typeof actionRegistry[action] === "object"
      ? actionRegistry[action]
      : null;
  if (!route || route.scope === "local") return null;
  const payloadSource =
    source ||
    text(selectedOwner && selectedOwner.source) ||
    text(data && data.owner && data.owner.source) ||
    text(data && data.option && data.option.owner && data.option.owner.source);
  if (
    !Array.isArray(route.sources) ||
    route.sources.indexOf(payloadSource) < 0 ||
    !Array.isArray(route.payloadKeys)
  ) {
    return null;
  }
  const input = data && typeof data === "object" ? data : {};
  const payload = {};
  route.payloadKeys.forEach(function (key) {
    if (key === "groupId") {
      const groupId = text(
        input.groupId || (input.option && input.option.value) || input.value,
      );
      if (groupId) payload.groupId = groupId;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(input, key)) {
      payload[key] = input[key];
    }
  });
  if (
    route.payloadKeys.some(function (key) {
      return !Object.prototype.hasOwnProperty.call(payload, key);
    })
  ) {
    return null;
  }
  if (route.scope === "target-owner") {
    const target = canonicalActionOwner(
      payloadSource,
      input.owner || (input.option && input.option.owner),
    );
    return target ? { owner: target, payload } : null;
  }
  if (route.scope === "selected-owner") {
    const selected = canonicalActionOwner(payloadSource, selectedOwner);
    return selected ? { owner: selected, payload } : null;
  }
  if (route.scope === "navigation-group" || route.scope === "global") {
    return { owner: null, payload };
  }
  return null;
}

function createAssistantWorkspaceAcpChildRuntime(source) {
  const model = {
    projectAssistantWorkspacePanel,
    statusTone,
  };
  const panelRenderer = {
    adoptPanelRegions,
    managedMount,
  };
  const renderChromePanel = createChromePanelRenderer({
    adoptPanelRegions: panelRenderer.adoptPanelRegions,
    managedMount: panelRenderer.managedMount,
    statusTone: model.statusTone,
  });
  const transcriptRenderer = {
    applyAssistantTranscriptEffects,
    applyAssistantTranscriptEffectsExact,
    renderAssistantTranscript,
    resetAssistantTranscriptVirtualState,
  };
  if (!model || !panelRenderer || !transcriptRenderer) {
    document.body.setAttribute("data-acp-child-failure", "module-missing");
    return null;
  }

  const generation =
    source +
    "-" +
    String(Date.now()) +
    "-" +
    Math.random().toString(36).slice(2);
  const elements = {
    root: document.querySelector('[data-role="root"]'),
    toolbar: document.querySelector('[data-role="toolbar"]'),
    banner: document.querySelector('[data-role="banner"]'),
    messageCounts: document.querySelector('[data-role="message-counts"]'),
    drawer: document.querySelector('[data-role="context-drawer"]'),
    empty: document.querySelector('[data-role="empty"]'),
    main: document.querySelector('[data-role="main"]'),
    conversation: document.querySelector('[data-role="conversation"]'),
    transcript: document.querySelector('[data-role="transcript"]'),
    plan: document.querySelector('[data-role="plan"]'),
    interaction: document.querySelector('[data-role="interaction"]'),
    composer: document.querySelector('[data-role="composer"]'),
    details: document.querySelector('[data-role="details-drawer"]'),
    viewMode:
      document.querySelector('[data-role="view-mode"]') ||
      document.querySelector(".asst-conversation-overlay-menu"),
    scrollToBottom: document.querySelector('[data-role="scroll-to-bottom"]'),
  };
  if (
    !elements.root ||
    !elements.transcript ||
    !elements.main ||
    !elements.empty
  ) {
    document.body.setAttribute("data-acp-child-failure", "module-missing");
    return null;
  }

  let snapshot = {
    source,
    navigation: {
      selectedOwner: null,
      selectedGroupId: null,
      groups: [],
      entries: [],
      canCreateOwner: false,
    },
    services: { items: [] },
    selection: emptySelection(null),
  };
  const ui = {
    chatDisplayMode: "plain",
    contextDrawerOpen: false,
    detailsDrawerOpen: false,
    permissionRequestOpen: false,
    elicitationDrawer: null,
    completedCollapsed: true,
    queuedCollapsed: true,
    runningCollapsed: false,
    unavailableCollapsed: false,
    archivedCollapsed: true,
    drawerGroupCollapsed: new Map(),
    expandedTranscriptRows: new Set(),
    replyDraft: "",
    replyDraftByOwner: new Map(),
    pendingReplyAdmissionOwnerKey: "",
    pendingReplyAdmissionRevision: 0,
    executionDisplayMode: "live",
    transcriptPaginationVirtualizationEnabled: true,
    replySubmissions: new Map(),
  };
  let labels = {};
  let actionRegistry = {};
  let actionSequence = 0;
  let regionCollapse = null;

  function selectedOwner(state) {
    const owner = state && state.selection && state.selection.owner;
    return canonicalActionOwner(source, owner);
  }

  function nextActionId(action) {
    actionSequence += 1;
    return [
      "assistant-workspace",
      generation,
      text(action) || "unknown",
      String(actionSequence),
    ].join("-");
  }

  function fail(reason) {
    document.body.setAttribute("data-acp-child-failure", reason);
    return false;
  }

  function sendAction(action, payload, owner, actionId, onResult) {
    const bridge = childBridge();
    if (!bridge) {
      if (onResult) onResult({ ok: false, error: "bridge-missing" });
      return fail("bridge-missing");
    }
    const envelope = {
      source,
      owner: canonicalActionOwner(source, owner),
      action: text(action),
      payload:
        payload && typeof payload === "object" && !Array.isArray(payload)
          ? payload
          : {},
      actionId: actionId || nextActionId(action),
    };
    try {
      const result = bridge.sendAction(envelope);
      if (onResult && result && typeof result.then === "function") {
        result.then(onResult, function (error) {
          onResult({ ok: false, error: text(error && error.message) });
        });
      }
    } catch (error) {
      if (onResult)
        onResult({ ok: false, error: text(error && error.message) });
    }
    return true;
  }

  function ownerReplies(owner) {
    return owner ? ui.replySubmissions.get(owner.ownerKey) || [] : [];
  }

  function activeReply(owner) {
    return ownerReplies(owner).find(function (reply) {
      return (
        reply.phase === "submitting" ||
        (reply.phase === "accepted" && !reply.progressObserved)
      );
    });
  }

  function reconcileReply(state) {
    const owner = selectedOwner(state);
    const receipt =
      state.selection &&
      state.selection.control &&
      state.selection.control.replySubmission;
    if (!owner || !receipt) return;
    for (const link of receipt.transcriptLinks || []) {
      const previous = ownerReplies(owner).find(function (entry) {
        return entry.actionId === link.actionId;
      });
      if (
        previous &&
        previous.phase !== "failed" &&
        previous.phase !== "superseded"
      ) {
        previous.transcriptItemId = link.transcriptItemId;
      }
    }
    const reply = ownerReplies(owner).find(function (entry) {
      return entry.actionId === receipt.actionId;
    });
    if (!reply) return;
    const wasSubmitting = reply.phase === "submitting";
    Object.assign(reply, receipt);
    if (receipt.displayText) reply.message = receipt.displayText;
    const control = state.selection.control;
    if (
      reply.phase === "accepted" &&
      (control.busy ||
        control.hint?.kind !== "waiting_user" ||
        JSON.stringify(control.interaction) !== reply.interactionSignature)
    )
      reply.progressObserved = true;
    if (wasSubmitting && reply.phase === "failed" && reply.draft) {
      ui.replyDraftByOwner.set(owner.ownerKey, reply.draft);
      ui.replyDraft = reply.draft;
      const input = elements.composer.querySelector(
        ".assistant-panel-reply-input",
      );
      if (input && !input.value) input.value = reply.draft;
    }
  }

  function replyPage(owner, page) {
    const replies = ownerReplies(owner).filter(function (reply) {
      return reply.message && reply.phase !== "superseded";
    });
    if (!replies.length) return page;
    // Local replies belong to the tail; historical pages retain their own cursor basis.
    if (
      page &&
      page.nextCursor !== null &&
      replies.some(function (reply) {
        return (
          !reply.canonicalSeen &&
          (reply.phase === "submitting" ||
            (reply.phase === "accepted" && !reply.progressObserved))
        );
      })
    )
      page = null;
    const items = page ? page.items.slice() : [];
    for (const reply of replies) {
      const found =
        reply.transcriptItemId &&
        items.findIndex(function (item) {
          return item.itemId === reply.transcriptItemId;
        });
      if (typeof found === "number" && found >= 0) {
        reply.canonicalSeen = true;
        if (reply.phase === "failed")
          items[found] = Object.assign({}, items[found], { status: "error" });
        continue;
      }
      if ((page && page.nextCursor !== null) || reply.canonicalSeen) continue;
      items.push({
        itemId: reply.transcriptItemId || reply.actionId,
        itemKind: "message",
        role: "user",
        text: reply.message,
        status: reply.phase === "failed" ? "error" : "complete",
        createdAt: reply.createdAt,
        updatedAt: null,
        revision: null,
      });
    }
    return Object.assign(
      {
        ownerKey: owner.ownerKey,
        pageKey: owner.ownerKey + "\nlocal-tail",
        startCursor: 0,
        limit: 80,
        totalVisibleItemCount: 0,
        previousCursor: null,
        nextCursor: null,
        sourceEventSeq: 0,
      },
      page || {},
      {
        items,
        totalVisibleItemCount:
          (page ? page.totalVisibleItemCount : 0) +
          items.length -
          (page ? page.items.length : 0),
      },
    );
  }

  function needsReplyOverlay(owner) {
    return ownerReplies(owner).some(function (reply) {
      return (
        reply.message &&
        reply.phase !== "superseded" &&
        (!reply.canonicalSeen || reply.phase === "failed")
      );
    });
  }

  function ack(publication, stage, outcome, reason, failure) {
    sendAction(
      ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.PUBLICATION_ACK,
      {
        publicationId: text(publication && publication.publicationId),
        documentGeneration: generation,
        stage,
        outcome,
        reason: reason || null,
        failure: failure || null,
      },
      publication && publication.owner,
    );
  }

  function captureReplyDraft() {
    const input =
      elements.composer &&
      elements.composer.querySelector(".assistant-panel-reply-input");
    ui.replyDraft = input ? String(input.value || "") : ui.replyDraft;
    const owner = selectedOwner(snapshot);
    if (owner) ui.replyDraftByOwner.set(owner.ownerKey, ui.replyDraft);
  }

  function readAuthImportInputFiles() {
    const inputs = elements.interaction
      ? Array.from(
          elements.interaction.querySelectorAll(
            "input[data-assistant-auth-import-file]",
          ),
        )
      : [];
    const jobs = [];
    inputs.forEach(function (input) {
      if (!input.files || input.files.length === 0) return;
      const file = input.files[0];
      const name =
        input.getAttribute("data-assistant-auth-import-name") || file.name;
      jobs.push(
        new Promise(function (resolve, reject) {
          const reader = new FileReader();
          reader.onload = function () {
            const raw = String(reader.result || "").trim();
            const mark = "base64,";
            const index = raw.indexOf(mark);
            if (index < 0) {
              reject(new Error("base64 conversion failed"));
              return;
            }
            resolve({
              name: name,
              contentBase64: raw.slice(index + mark.length),
            });
          };
          reader.onerror = function () {
            reject(new Error("file read failed"));
          };
          reader.readAsDataURL(file);
        }),
      );
    });
    return Promise.all(jobs);
  }

  function submitAuthImport() {
    const owner = selectedOwner(snapshot);
    if (!owner || activeReply(owner)) return;
    const reply = {
      actionId: nextActionId("auth-import-run"),
      phase: "submitting",
      message: "",
      draft: "",
      transcriptItemId: null,
      createdAt: new Date().toISOString(),
    };
    const entries = ownerReplies(owner);
    entries.push(reply);
    ui.replySubmissions.set(owner.ownerKey, entries.slice(-20));
    if (ui.replySubmissions.size > 32) {
      for (const [oldOwner, oldReplies] of ui.replySubmissions) {
        if (
          oldOwner !== owner.ownerKey &&
          !oldReplies.some(function (entry) {
            return entry.phase === "submitting";
          })
        )
          ui.replySubmissions.delete(oldOwner);
        if (ui.replySubmissions.size <= 32) break;
      }
    }
    // Read the inputs before rendering removes or disables the import controls.
    const reading = readAuthImportInputFiles();
    renderPanel();
    const route = function (payload) {
      const routed = resolvePanelActionEnvelope(
        "auth-import-run",
        payload,
        owner,
        actionRegistry,
        source,
      );
      if (!routed) {
        fail("invalid-action-route");
        return;
      }
      sendAction(
        "auth-import-run",
        routed.payload,
        routed.owner,
        reply.actionId,
        function (result) {
          const receipt = result && result.replySubmission;
          Object.assign(
            reply,
            isAssistantReplySubmission(receipt) &&
              receipt.actionId === reply.actionId
              ? receipt
              : { phase: result?.ok === false ? "failed" : "superseded" },
          );
          if (selectedOwner(snapshot)?.ownerKey === owner.ownerKey)
            renderPanel();
        },
      );
    };
    reading
      .then(function (files) {
        route({ providerId: "", files: files, error: "" });
      })
      .catch(function (error) {
        route({
          providerId: "",
          files: [],
          error: text(error && error.message),
        });
      });
  }

  function currentTranscript() {
    const region = snapshot.selection && snapshot.selection.transcript;
    const owner = selectedOwner(snapshot);
    if (!region || typeof region !== "object") return null;
    if (region.status === "idle") return owner ? null : region;
    return ownerMatches(region.owner, source, owner && owner.ownerKey)
      ? region
      : null;
  }

  function markdown(value) {
    return renderSidebarMarkdown(value);
  }

  function formatTime(value) {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : text(value);
  }

  function renderTranscript() {
    const owner = selectedOwner(snapshot);
    const region = currentTranscript();
    let state = "idle";
    const localPage = owner && replyPage(owner, rendererPage(region));
    if (localPage) state = "ready";
    else if (owner) {
      if (!region || region.status === "loading") {
        state = "loading";
      } else if (region.status === "failed") {
        state = "failed";
      } else {
        state = rendererPage(region) ? "ready" : "loading";
      }
    }
    // The wrapper owns the placeholder/mode boundary; entering a non-ready
    // state removes the rows through its diff and resets the imperative
    // virtual state through the injected reset (the old showTranscriptState
    // clear). While ready, the wrapper vnode is null and the imperative
    // renderer owns the container content.
    renderTranscriptRegion({
      container: elements.transcript,
      state,
      message: state === "failed" ? errorMessage(region) : "",
      mode: ui.chatDisplayMode,
      ownerKey: owner ? owner.ownerKey : "",
      onResetVirtualState: function (container) {
        transcriptRenderer.resetAssistantTranscriptVirtualState(
          container,
          owner ? owner.ownerKey : "",
        );
        container.removeAttribute("data-assistant-transcript-order-key");
        container.removeAttribute("data-assistant-transcript-mode-key");
        // Rows are owned by the imperative renderer, outside Preact's vnode tree.
        for (const row of container.querySelectorAll(
          "[data-assistant-row-key], .assistant-transcript-virtual-spacer",
        ))
          row.remove();
      },
    });
    if (state !== "ready") {
      return true;
    }
    const page = localPage || rendererPage(region);
    return renderTranscriptPage(
      owner,
      page,
      region ? region.transcriptRevision : 0,
    );
  }

  function renderTranscriptPage(owner, page, transcriptRevision) {
    transcriptRenderer.renderAssistantTranscript({
      container: elements.transcript,
      items: page.items,
      virtualized: ui.transcriptPaginationVirtualizationEnabled !== false,
      ownerKey: owner.ownerKey,
      page,
      transcriptRevision,
      mode: ui.chatDisplayMode,
      variant: source === "acp-chat" ? "acp-chat" : "skillrunner",
      expandedIds: ui.expandedTranscriptRows,
      renderMarkdown: markdown,
      formatTime,
      labels:
        labels && labels.assistantPanel && labels.assistantPanel.transcript
          ? labels.assistantPanel.transcript
          : labels.transcript || {},
      emptyText:
        text(
          labels &&
            labels.assistantPanel &&
            labels.assistantPanel.transcript &&
            labels.assistantPanel.transcript.empty,
        ) || "",
      onRequestPage: function (request) {
        const cursor = Number(request && request.cursor);
        if (!Number.isFinite(cursor)) return;
        sendAction(
          ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.LOAD_TRANSCRIPT_PAGE,
          {
            request: {
              cursor: Math.max(0, Math.floor(cursor)),
              limit: Math.max(1, Math.floor(Number(request.limit) || 80)),
            },
          },
          owner,
        );
      },
      onToggleExpanded: function (id) {
        if (ui.expandedTranscriptRows.has(id)) {
          ui.expandedTranscriptRows.delete(id);
        } else {
          ui.expandedTranscriptRows.add(id);
        }
        renderTranscript();
      },
    });
    return true;
  }

  // Pi Conversations clear the composer only after the host durably admits
  // the turn: the coordinator bumps composer.sendAdmissionRevision on
  // admission, so a preflight/busy state never clears an unadmitted draft.
  function applyPendingReplyAdmission() {
    if (source !== "pi-conversations") return;
    const ownerKey = text(ui.pendingReplyAdmissionOwnerKey);
    if (!ownerKey) return;
    const owner = selectedOwner(snapshot);
    if (!owner || text(owner.ownerKey) !== ownerKey) {
      ui.pendingReplyAdmissionOwnerKey = "";
      ui.pendingReplyAdmissionRevision = 0;
      return;
    }
    const composer =
      snapshot && snapshot.selection ? snapshot.selection.composer : null;
    const revision =
      composer && typeof composer.sendAdmissionRevision === "number"
        ? composer.sendAdmissionRevision
        : 0;
    if (!(revision > ui.pendingReplyAdmissionRevision)) return;
    ui.pendingReplyAdmissionOwnerKey = "";
    ui.pendingReplyAdmissionRevision = 0;
    ui.replyDraft = "";
    ui.replyDraftByOwner.set(ownerKey, "");
    const input =
      elements.composer &&
      elements.composer.querySelector(".assistant-panel-reply-input");
    if (input) input.value = "";
  }

  function handlePanelAction(action, data) {
    const payload = data && typeof data === "object" ? data : {};
    if (
      action ===
      ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.OPEN_CONVERSATION_MENU
    ) {
      sendAction(
        ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.OPEN_CONVERSATION_MENU,
        {},
        null,
      );
      return;
    }
    if (action === "open-context-drawer") {
      ui.contextDrawerOpen = true;
      renderPanel();
      return;
    }
    if (action === "close-context-drawer") {
      ui.contextDrawerOpen = false;
      renderPanel();
      return;
    }
    if (action === "open-details-drawer") {
      ui.detailsDrawerOpen = true;
      renderPanel();
      const owner = selectedOwner(snapshot);
      if (owner)
        sendAction(
          ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.REQUEST_OWNER_DETAILS,
          {},
          owner,
        );
      return;
    }
    if (action === "close-details-drawer") {
      ui.detailsDrawerOpen = false;
      renderPanel();
      return;
    }
    if (action === "open-permission-request") {
      const request =
        snapshot.selection &&
        snapshot.selection.permission &&
        snapshot.selection.permission.request;
      ui.permissionRequestOpen = Boolean(request);
      renderPanel();
      return;
    }
    if (action === "close-permission-request") {
      ui.permissionRequestOpen = false;
      renderPanel();
      return;
    }
    if (action === "open-elicitation") {
      const id = snapshot.selection?.control?.elicitation?.id;
      if (id && selectedOwner(snapshot) && source !== "skillrunner") {
        ui.elicitationDrawer ||= { id, pending: false, failed: false };
        renderPanel();
      }
      return;
    }
    if (action === "toggle-drawer-section") {
      if (text(payload.sectionId) === "running") {
        ui.runningCollapsed = !ui.runningCollapsed;
        renderPanel();
      } else if (text(payload.sectionId) === "completed") {
        ui.completedCollapsed = !ui.completedCollapsed;
        renderPanel();
      } else if (text(payload.sectionId) === "queued") {
        ui.queuedCollapsed = !ui.queuedCollapsed;
        renderPanel();
      } else if (text(payload.sectionId) === "unavailable") {
        ui.unavailableCollapsed = !ui.unavailableCollapsed;
        renderPanel();
      }
      return;
    }
    if (action === "toggle-drawer-group") {
      const sectionId = text(payload.sectionId);
      const groupKey = text(payload.groupKey || payload.backendId);
      const key = sectionId && groupKey ? sectionId + "\n" + groupKey : "";
      if (key) {
        ui.drawerGroupCollapsed.set(
          key,
          ui.drawerGroupCollapsed.get(key) !== true,
        );
        renderPanel();
      }
      return;
    }
    if (action === "set-chat-display-mode") {
      ui.chatDisplayMode = payload.mode === "bubble" ? "bubble" : "plain";
      renderPanel();
      renderTranscript();
      return;
    }
    if (
      action === "set-active-conversation" &&
      payload.option &&
      payload.option.sentinel === "show-more"
    ) {
      ui.contextDrawerOpen = true;
      renderPanel();
      return;
    }
    if (
      action === "set-active-conversation" ||
      action === "select-run" ||
      action === "select-task"
    ) {
      ui.contextDrawerOpen = false;
      renderPanel();
    }
    if (action === "auth-import-run") {
      submitAuthImport();
      return;
    }
    captureReplyDraft();
    if (source === "pi-conversations" && action === "send-prompt") {
      const pendingOwner = selectedOwner(snapshot);
      const composer =
        snapshot && snapshot.selection ? snapshot.selection.composer : null;
      ui.pendingReplyAdmissionOwnerKey = pendingOwner
        ? text(pendingOwner.ownerKey)
        : "";
      ui.pendingReplyAdmissionRevision =
        composer && typeof composer.sendAdmissionRevision === "number"
          ? composer.sendAdmissionRevision
          : 0;
    }
    const routed = resolvePanelActionEnvelope(
      action,
      payload,
      selectedOwner(snapshot),
      actionRegistry,
      source,
    );
    if (!routed) {
      fail("invalid-action-route");
      return;
    }
    if (action === "resolve-elicitation") {
      const drawer = ui.elicitationDrawer;
      if (
        !drawer ||
        drawer.pending ||
        drawer.id !== routed.payload.elicitationId ||
        drawer.id !== snapshot.selection?.control?.elicitation?.id
      ) {
        return;
      }
      drawer.pending = true;
      drawer.failed = false;
      renderPanel();
      sendAction(action, routed.payload, routed.owner, undefined, (result) => {
        if (ui.elicitationDrawer !== drawer || result?.ok !== false) return;
        drawer.pending = false;
        drawer.failed = true;
        renderPanel();
      });
      return;
    }
    const replying = [
      "send-prompt",
      "reply-run",
      "select-interaction-option",
      "submit-interaction-files",
      "resolve-permission",
      "auth-import-run",
    ].includes(action);
    if (!replying || !routed.owner) {
      sendAction(action, routed.payload, routed.owner);
      return;
    }
    const owner = routed.owner;
    if (activeReply(owner)) {
      // ACP reverse requests can arrive before the prompt action settles.
      if (action === "resolve-permission" && source !== "skillrunner") {
        sendAction(action, routed.payload, owner);
      }
      return;
    }
    const auth =
      snapshot.selection &&
      snapshot.selection.control &&
      snapshot.selection.control.status === "waiting_auth";
    const message =
      action === "select-interaction-option"
        ? text(payload.responseLabel)
        : action === "reply-run" || action === "send-prompt"
          ? text(payload.message)
          : "";
    if (
      (action === "reply-run" || action === "send-prompt") &&
      !message &&
      !(auth && payload.selection)
    )
      return;
    const reply = {
      actionId: nextActionId(action),
      phase: "submitting",
      transcriptItemId: null,
      message: auth ? "" : message,
      draft: auth ? "" : text(payload.message),
      createdAt: new Date().toISOString(),
      auth,
      interactionSignature: JSON.stringify(
        snapshot.selection?.control?.interaction,
      ),
      progressObserved: false,
    };
    const entries = ownerReplies(owner);
    entries.push(reply);
    ui.replySubmissions.set(owner.ownerKey, entries.slice(-20));
    if (ui.replySubmissions.size > 32) {
      for (const [oldOwner, oldReplies] of ui.replySubmissions) {
        if (
          oldOwner !== owner.ownerKey &&
          !oldReplies.some(function (entry) {
            return entry.phase === "submitting";
          })
        )
          ui.replySubmissions.delete(oldOwner);
        if (ui.replySubmissions.size <= 32) break;
      }
    }
    if (message) {
      ui.replyDraft = "";
      ui.replyDraftByOwner.set(owner.ownerKey, "");
      const input = elements.composer.querySelector(
        ".assistant-panel-reply-input",
      );
      if (input) input.value = "";
    }
    renderPanel();
    renderTranscript();
    sendAction(
      action,
      routed.payload,
      owner,
      reply.actionId,
      function (result) {
        const receipt = result && result.replySubmission;
        if (
          isAssistantReplySubmission(receipt) &&
          receipt.actionId === reply.actionId
        ) {
          Object.assign(reply, receipt);
          if (receipt.displayText) reply.message = receipt.displayText;
        } else if (reply.phase === "submitting" && result) {
          reply.phase = result.ok === false ? "failed" : "superseded";
          reply.error = result.ok === false ? text(result.error) : null;
        }
        if (reply.phase === "failed" && reply.draft)
          ui.replyDraftByOwner.set(owner.ownerKey, reply.draft);
        if (selectedOwner(snapshot)?.ownerKey !== owner.ownerKey) return;
        if (reply.phase === "failed" && reply.draft) {
          ui.replyDraft = reply.draft;
          const input = elements.composer.querySelector(
            ".assistant-panel-reply-input",
          );
          if (input && !input.value) input.value = reply.draft;
        }
        renderPanel();
        renderTranscript();
      },
    );
    const transcriptPage = rendererPage(currentTranscript());
    if (transcriptPage && transcriptPage.nextCursor !== null) {
      sendAction(
        ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.LOAD_TRANSCRIPT_PAGE,
        { request: { cursor: null, limit: 80 } },
        owner,
      );
    }
  }

  function renderPanel(preserveDraft) {
    if (preserveDraft !== true) captureReplyDraft();
    applyPendingReplyAdmission();
    const permission =
      snapshot.selection &&
      snapshot.selection.permission &&
      snapshot.selection.permission.request;
    if (!permission) {
      ui.permissionRequestOpen = false;
    }
    if (
      ui.elicitationDrawer?.id !== snapshot.selection?.control?.elicitation?.id
    ) {
      ui.elicitationDrawer = null;
    }
    const panel = model.projectAssistantWorkspacePanel(snapshot, ui, labels);
    const pendingReply = activeReply(selectedOwner(snapshot));
    if (pendingReply) {
      const acpPermission = source !== "skillrunner" && Boolean(permission);
      if (pendingReply.auth && panel.interaction?.auth) {
        panel.interaction = Object.assign({}, panel.interaction, {
          actions: [],
          auth: Object.assign({}, panel.interaction.auth, {
            actionPending: true,
          }),
        });
      } else if (
        !acpPermission &&
        !panel.interaction?.elicitationAvailable &&
        !panel.interaction?.authenticationMethods?.length
      ) {
        panel.interaction = {
          kind: "notice",
          message:
            text(labels?.assistantPanel?.reply?.submitting) || "Submitting…",
        };
      }
      panel.reply = Object.assign({}, panel.reply, {
        enabled: false,
        inputEnabled: false,
        sending: false,
        submitLabel:
          text(labels?.assistantPanel?.reply?.submitting) || "Submitting…",
      });
      if (!acpPermission) panel.drawers.permissionRequestOpen = false;
    }
    renderChromePanel(panel, {
      managed: true,
      root: elements.root,
      onAction: handlePanelAction,
      regions: {
        toolbar: elements.toolbar,
        banner: elements.banner,
        messageCounter: elements.messageCounts,
        conversation: elements.conversation,
        plan: elements.plan,
        hint: elements.interaction,
        reply: elements.composer,
        drawer: elements.drawer,
        details: elements.details,
      },
    });
    const owner = selectedOwner(snapshot);
    renderStaticChrome({
      viewModeContainer: elements.viewMode,
      viewMode: ui.chatDisplayMode,
      labels: labels || {},
      onSelectViewMode: function (mode) {
        ui.chatDisplayMode = mode;
        renderTranscript();
      },
      emptyContainer: elements.empty,
      emptyText: text(labels && labels.emptySelection),
    });
    elements.empty.classList.toggle("hidden", Boolean(owner));
    elements.main.classList.remove("hidden");
    elements.drawer.classList.toggle("hidden", !ui.contextDrawerOpen);
    elements.details.classList.toggle("hidden", !ui.detailsDrawerOpen);
    document.title =
      text(panel && panel.context && panel.context.title) ||
      text(labels && labels.title);
    return true;
  }

  function renderMutationEffect(result, publication) {
    const effect = result.effect || {};
    const owner = selectedOwner(result.snapshot);
    const region =
      result.snapshot &&
      result.snapshot.selection &&
      result.snapshot.selection.transcript;
    const page = rendererPage(region);
    return transcriptRenderer.applyAssistantTranscriptEffectsExact({
      container: elements.transcript,
      effect,
      affectedItems: effect.affectedItems || [],
      virtualized:
        !!page && ui.transcriptPaginationVirtualizationEnabled !== false,
      ownerKey: owner ? owner.ownerKey : undefined,
      page: page || undefined,
      mode: ui.chatDisplayMode,
      variant: source === "acp-chat" ? "acp-chat" : "skillrunner",
      expandedIds: ui.expandedTranscriptRows,
      renderMarkdown: markdown,
      formatTime,
      labels:
        labels && labels.assistantPanel && labels.assistantPanel.transcript
          ? labels.assistantPanel.transcript
          : labels.transcript || {},
      onEffectRendered: function (observation) {
        sendAction(
          ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.PUBLICATION_RENDER_OBSERVATION,
          Object.assign(
            {
              publicationId: text(publication && publication.publicationId),
            },
            observation || {},
          ),
          publication && publication.owner,
        );
      },
    });
  }

  function recoverRenderFailure(result, publication) {
    let rendered = true;
    if (result && result.publicationKind === "transcript") {
      const owner = selectedOwner(snapshot);
      transcriptRenderer.resetAssistantTranscriptVirtualState(
        elements.transcript,
        owner ? owner.ownerKey : "",
      );
      elements.transcript.removeAttribute(
        "data-assistant-transcript-order-key",
      );
      elements.transcript.removeAttribute("data-assistant-transcript-mode-key");
      // Bounded failure recovery intentionally hard-resets the container:
      // unmount the wrapper vnode first so its next render starts from a
      // clean slate, then drop the imperatively managed rows.
      renderTranscriptRegionReset(elements.transcript);
      while (elements.transcript.firstChild) {
        elements.transcript.removeChild(elements.transcript.firstChild);
      }
      rendered = renderTranscript();
    } else {
      rendered = renderPanel();
      if (result && result.publicationKind === "owner-navigation") {
        renderTranscript();
      }
    }
    sendAction(
      ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.PUBLICATION_RENDER_OBSERVATION,
      {
        publicationId: text(publication && publication.publicationId),
        renderPath: "recovery-full",
        insertedRows: 0,
        updatedRows: 0,
        removedRows: 0,
        measuredRows: 0,
      },
      publication && publication.owner,
    );
    return rendered;
  }

  const controller = createController({
    source,
    getSnapshot: function () {
      return snapshot;
    },
    setSnapshot: function (next) {
      snapshot = next;
    },
    getOwnerKey: function (state) {
      return text(
        state &&
          state.selection &&
          state.selection.owner &&
          state.selection.owner.ownerKey,
      );
    },
    ack: function (publication, stage, outcome, reason, renderFailure) {
      const failureStage = {
        "owner-navigation": "projection",
        "service-status": "banner",
        "owner-control": "banner",
        "message-counts": "message-counts",
        transcript: "transcript",
        plan: "plan",
        permission: "permission",
        composer: "composer",
        "owner-presentation": "banner",
        "owner-details": "details-drawer",
      }[publication.publicationKind];
      ack(
        publication,
        stage,
        outcome,
        reason,
        renderFailure ||
          (reason === "render-failed"
            ? {
                stage: failureStage || "projection",
                code: "render-failed",
              }
            : null),
      );
    },
    recoverRenderFailure,
    render: function (result, publication) {
      reconcileReply(result.snapshot);
      if (result.publicationKind === "transcript") {
        if (needsReplyOverlay(selectedOwner(result.snapshot))) {
          const previous = snapshot;
          snapshot = result.snapshot;
          try {
            return renderTranscript();
          } finally {
            snapshot = previous;
          }
        }
        return result.effect && result.effect.kind === "mutations"
          ? renderMutationEffect(result, publication)
          : result.effect && result.effect.kind === "cache-page"
            ? renderTranscriptPage(
                selectedOwner(result.snapshot),
                rendererPage(result.effect.region),
                result.effect.region.transcriptRevision,
              )
            : (function () {
                const previous = snapshot;
                snapshot = result.snapshot;
                try {
                  return renderTranscript();
                } finally {
                  snapshot = previous;
                }
              })();
      }
      if (result.publicationKind === "owner-navigation") {
        captureReplyDraft();
        const nextOwner = selectedOwner(result.snapshot);
        applyOwnerNavigationUiTransition(ui, result.ownerChanged, nextOwner);
      }
      const previous = snapshot;
      snapshot = result.snapshot;
      try {
        renderPanel(result.ownerChanged === true);
        if (
          result.publicationKind === "owner-control" &&
          ownerReplies(selectedOwner(snapshot)).length
        )
          renderTranscript();
        if (result.publicationKind === "owner-navigation") {
          renderTranscript();
        }
        return true;
      } finally {
        snapshot = previous;
      }
    },
  });

  function configure(payload) {
    const config =
      payload &&
      payload.configuration &&
      typeof payload.configuration === "object"
        ? payload.configuration
        : {};
    const mode = text(config.executionDisplayMode);
    ui.executionDisplayMode =
      mode === "boundary" || mode === "silent" ? mode : "live";
    ui.transcriptPaginationVirtualizationEnabled =
      config.transcriptPaginationVirtualizationEnabled !== false;
    actionRegistry =
      config.actionRegistry &&
      typeof config.actionRegistry === "object" &&
      !Array.isArray(config.actionRegistry)
        ? config.actionRegistry
        : {};
    labels =
      payload && payload.labels && typeof payload.labels === "object"
        ? payload.labels
        : {};
    if (regionCollapse) regionCollapse.refreshLabels();
    renderPanel();
  }

  function ready() {
    return sendAction(
      ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS.READY,
      { documentGeneration: generation },
      null,
    );
  }

  window.addEventListener("message", function (event) {
    const data = event.data || {};
    if (data.type === ASSISTANT_WORKSPACE_MESSAGE_TYPES.CHILD_READY_REQUEST) {
      ready();
      return;
    }
    if (data.type === ASSISTANT_WORKSPACE_MESSAGE_TYPES.CLOSE_DRAWERS) {
      ui.contextDrawerOpen = false;
      ui.detailsDrawerOpen = false;
      ui.permissionRequestOpen = false;
      renderPanel();
      return;
    }
    if (data.type === ASSISTANT_WORKSPACE_MESSAGE_TYPES.SURFACE_BOOTSTRAP) {
      configure(data.payload || {});
      return;
    }
    if (data.type === ASSISTANT_WORKSPACE_MESSAGE_TYPES.ACP_PUBLICATION) {
      controller.applyPublication(data.payload || {});
    }
  });

  renderPanel();
  renderTranscript();
  // Chrome-only collapse state for toolbar/banner/composer: container-class
  // driven, outside the region render pipeline and signature boundaries.
  regionCollapse = createRegionCollapseController({
    root: elements.root,
    regions: {
      toolbar: elements.toolbar,
      banner: elements.banner,
      composer: elements.composer,
    },
    getLabels: function () {
      return labels && labels.assistantPanel && labels.assistantPanel.collapse;
    },
  });
  ready();
  return { applyPublication: controller.applyPublication };
}

function boot() {
  const source = childSource();
  if (!source) {
    document.body.setAttribute("data-acp-child-failure", "invalid-source");
    return null;
  }
  return createAssistantWorkspaceAcpChildRuntime(source);
}

export {
  applyOwnerNavigationUiTransition,
  boot,
  createAssistantWorkspaceAcpChildRuntime,
  createClient,
  createController,
  createPageRequest,
  errorMessage,
  createReceiver,
  ownerMatches,
  readRegion,
  readStateRegion,
  rendererPage,
  resolvePanelActionEnvelope,
  transcriptStateSignature,
  wireFieldRegistry,
};

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
