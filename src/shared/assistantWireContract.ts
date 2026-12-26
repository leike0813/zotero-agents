/**
 * Assistant Workspace / SkillRunner sidebar wire contract — single source of
 * truth for cross-process message envelope types, bridge keys, out-of-band
 * action vocabulary, and publication wire field lists.
 *
 * Imported both by the Zotero-side modules (src/modules/**) and by the
 * sidebar page bundles (src/sidebar/**). This file must stay free of imports
 * from src/modules/** so page bundles never pull in privileged code.
 */

// ---------------------------------------------------------------------------
// Publication wire identity and field lists
// ---------------------------------------------------------------------------

export const ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA =
  "zotero-agents.assistant-workspace-publication.v1" as const;

export const ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS: ReadonlySet<string> =
  new Set([
    "regions",
    "selectedTranscript",
    "selectedTranscriptPage",
    "transcriptState",
    "transcriptRegion",
    "selectedRun",
    "selectedRequestId",
    "activeConversationId",
    "deliveryRevision",
    "initialization",
    "tab",
    "totalItemCount",
    "eventSeq",
    "uiRevision",
    "baseUiRevision",
  ]);

export const ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS: readonly string[] =
  [
    "schema",
    "publicationId",
    "owner",
    "publicationKind",
    "publicationForm",
    "publicationCause",
    "regionRevision",
    "deliverySequence",
    "payload",
  ];

export const ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS: readonly string[] = [
  "owner",
  "status",
  "error",
  "page",
  "transcriptRevision",
];

export const ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS: readonly string[] = [
  "page",
  "baseTranscriptRevision",
  "transcriptRevision",
  "mutations",
];

/**
 * Payload keys per non-transcript publication kind. The authoritative kind
 * list lives in ASSISTANT_WORKSPACE_REGION_REGISTRY (src/modules); this map
 * must cover every kind except "transcript" (guarded by tests/core/190).
 */
export const ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS: Record<
  string,
  readonly string[]
> = {
  "owner-navigation": [
    "selectedOwner",
    "selectedGroupId",
    "groups",
    "entries",
    "queuedEntries",
    "canCreateOwner",
    "notice",
  ],
  "service-status": ["items"],
  "owner-control": [
    "status",
    "busy",
    "hint",
    "interaction",
    "connection",
    "execution",
    "authentication",
    "permissionPolicy",
    "badges",
    "replySubmission",
  ],
  "message-counts": ["counts"],
  plan: ["items"],
  permission: ["request"],
  composer: ["reply", "runtimeOptions"],
  "owner-presentation": [
    "title",
    "subtitle",
    "description",
    "notice",
    "metadata",
    "usage",
  ],
  "owner-details": [
    "status",
    "title",
    "subtitle",
    "sections",
    "actions",
    "error",
  ],
};

/**
 * Payload keys a publication kind accepts on top of its required keys.
 * Adapters that do not carry the optional field may omit it; the exact-key
 * wire assertion admits the declared superset only. "composer.resources"
 * carries Pi Conversation one-send composer resources.
 */
export const ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS: Record<
  string,
  readonly string[]
> = {
  "owner-control": ["elicitation"],
  composer: [
    "resources",
    "errors",
    "sendAdmissionRevision",
    "interactionBatch",
  ],
  "owner-navigation": ["archivedEntries"],
  "owner-details": ["failureId"],
};
export function assistantWorkspacePublicationPayloadKeys(
  kind: string,
  payload: unknown,
): readonly string[] {
  const keys = ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS[kind] || [];
  const optional =
    ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS[kind] || [];
  const presentOptional =
    payload && typeof payload === "object"
      ? optional.filter((key) =>
          Object.prototype.hasOwnProperty.call(payload, key),
        )
      : [];
  return [...keys, ...presentOptional];
}

export const ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS: readonly string[] = [
  "requestId",
  "approvalKind",
  "title",
  "summary",
  "tool",
  "review",
  "options",
];

// ---------------------------------------------------------------------------
// Message envelope types (host <-> shell <-> child pages)
// ---------------------------------------------------------------------------

export const ASSISTANT_WORKSPACE_MESSAGE_PREFIX =
  "assistant-workspace:" as const;

export const ASSISTANT_WORKSPACE_MESSAGE_TYPES = {
  // Host -> shell.
  INIT: "assistant-workspace:init",
  SURFACE_CONFIG: "assistant-workspace:surface-config",
  CHILD_PUBLICATION: "assistant-workspace:child-publication",
  // Host -> shell, harness only: sent by addon/content/harness/harness-host.js
  // (the read-only test harness); production host code never sends it.
  SET_TAB: "assistant-workspace:set-tab",
  // Shell -> host.
  ACTION: "assistant-workspace:action",
  CHILD_ACTION: "assistant-workspace:child-action",
  PUBLICATION_ACK: "assistant-workspace:publication-ack",
  // Shell -> child pages.
  CHILD_READY_REQUEST: "assistant-workspace:child-ready-request",
  ACP_PUBLICATION: "assistant-workspace:acp-publication",
  SURFACE_BOOTSTRAP: "assistant-workspace:surface-bootstrap",
  CLOSE_DRAWERS: "assistant-workspace:close-drawers",
} as const;

export type AssistantWorkspaceMessageType =
  (typeof ASSISTANT_WORKSPACE_MESSAGE_TYPES)[keyof typeof ASSISTANT_WORKSPACE_MESSAGE_TYPES];

// ---------------------------------------------------------------------------
// Shared wire identity types
//
// Canonical home for the structural types that travel on the wire. They were
// moved here from src/modules/assistant/publication/assistantWorkspacePublication.ts, which
// re-exports them so existing import sites keep working.
// ---------------------------------------------------------------------------

/** Tabs hosted by the Assistant Workspace shell. */
export type AssistantWorkspaceTab =
  | "pi-conversations"
  | "acp-chat"
  | "pi-skill-runs"
  | "acp-skills"
  | "skillrunner";

export type AssistantWorkspacePublicationSource =
  | "pi-conversations"
  | "acp-chat"
  | "pi-skill-runs"
  | "acp-skills"
  | "skillrunner";

export type AssistantWorkspaceOwner =
  | {
      source: "pi-conversations";
      ownerKey: string;
      conversationId: string;
    }
  | {
      source: "acp-chat";
      ownerKey: string;
      backendId: string;
      conversationId: string;
    }
  | {
      source: "pi-skill-runs";
      ownerKey: string;
      requestId: string;
    }
  | {
      source: "acp-skills";
      ownerKey: string;
      requestId: string;
    }
  | {
      source: "skillrunner";
      ownerKey: string;
      /** Assigned backend request id; null for unassigned local runs. */
      requestId: string | null;
      runKey: string;
    };

export type AssistantReplySubmission = {
  actionId: string;
  phase: "submitting" | "accepted" | "failed" | "superseded";
  transcriptItemId: string | null;
  error: string | null;
  displayText: string | null;
  transcriptLinks?: Array<{ actionId: string; transcriptItemId: string }>;
};

export function isAssistantReplySubmission(
  value: unknown,
): value is AssistantReplySubmission {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return (
    Object.keys(entry)
      .filter((key) => key !== "transcriptLinks")
      .sort()
      .join(",") === "actionId,displayText,error,phase,transcriptItemId" &&
    (entry.transcriptLinks === undefined ||
      (Array.isArray(entry.transcriptLinks) &&
        entry.transcriptLinks.length <= 20 &&
        entry.transcriptLinks.every(
          (link) =>
            link &&
            typeof link === "object" &&
            Object.keys(link).sort().join(",") ===
              "actionId,transcriptItemId" &&
            typeof link.actionId === "string" &&
            link.actionId.length > 0 &&
            link.actionId.length <= 256 &&
            typeof link.transcriptItemId === "string" &&
            link.transcriptItemId.length > 0 &&
            link.transcriptItemId.length <= 256,
        ))) &&
    typeof entry.actionId === "string" &&
    entry.actionId.length > 0 &&
    entry.actionId.length <= 256 &&
    ["submitting", "accepted", "failed", "superseded"].includes(
      String(entry.phase),
    ) &&
    (entry.transcriptItemId === null ||
      (typeof entry.transcriptItemId === "string" &&
        entry.transcriptItemId.length <= 256)) &&
    (entry.displayText === null ||
      (typeof entry.displayText === "string" &&
        entry.displayText.length <= 4000)) &&
    (entry.error === null ||
      (typeof entry.error === "string" && entry.error.length <= 2000))
  );
}

export type AssistantWorkspacePublicationAckStage =
  | "shell-receive"
  | "shell-forward"
  | "child-apply"
  | "render-complete";

export type AssistantWorkspacePublicationAck = {
  publicationId: string;
  stage: AssistantWorkspacePublicationAckStage;
  outcome: "accepted" | "rejected";
  reason:
    | "old-owner"
    | "stale"
    | "gap"
    | "superseded"
    | "invalid"
    | "render-failed"
    | null;
  failure: {
    stage:
      | "projection"
      | "toolbar"
      | "banner"
      | "message-counts"
      | "transcript"
      | "plan"
      | "permission"
      | "composer"
      | "context-drawer"
      | "details-drawer";
    code:
      | "module-missing"
      | "bridge-missing"
      | "projection-failed"
      | "render-failed"
      | "effect-invalid"
      | "container-missing"
      | "node-map-missing"
      | "page-items-missing"
      | "page-invalid"
      | "virtual-reconcile-failed"
      | "row-reconcile-failed"
      | "dom-commit-failed";
  } | null;
};

// ---------------------------------------------------------------------------
// Bridge keys (window globals installed by host/shell, read by child pages)
// ---------------------------------------------------------------------------

export const ASSISTANT_WORKSPACE_SHELL_BRIDGE_KEY =
  "__zsAssistantWorkspaceBridge";

export const ASSISTANT_WORKSPACE_ACP_CHILD_BRIDGE_KEY =
  "__zsAssistantWorkspaceAcpBridge";

// ---------------------------------------------------------------------------
// Out-of-band action vocabulary
//
// These actions travel on the bridge envelopes directly; they are not routed
// through ASSISTANT_WORKSPACE_ACTION_REGISTRY (which is delivered to children
// at runtime via the surface configuration).
// ---------------------------------------------------------------------------

/** Shell -> host actions handled by handleShellAction. */
export const ASSISTANT_WORKSPACE_SHELL_ACTIONS = {
  READY: "ready",
  SET_TAB: "set-tab",
  CLOSE_SIDEBAR: "close-sidebar",
} as const;

/** Child -> host control-plane actions handled inline by the child dispatcher. */
export const ASSISTANT_WORKSPACE_CHILD_CONTROL_ACTIONS = {
  OPEN_CONVERSATION_MENU: "open-conversation-menu",
  READY: "ready",
  PUBLICATION_ACK: "publication-ack",
  PUBLICATION_RENDER_OBSERVATION: "publication-render-observation",
  // These two also exist in ASSISTANT_WORKSPACE_ACTION_REGISTRY, but the host
  // short-circuits them inline inside the child dispatcher before registry
  // routing; listed here so both sides share one vocabulary.
  LOAD_TRANSCRIPT_PAGE: "load-transcript-page",
  REQUEST_OWNER_DETAILS: "request-owner-details",
} as const;
