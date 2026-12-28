import {
  ASSISTANT_WORKSPACE_SOURCE_REGISTRY,
  type AssistantWorkspaceSourceId,
} from "../../../shared/assistantWorkspaceSourceRegistry";
import type { AssistantMessageCountsSnapshot } from "./assistantMessageCounts";
import type { WorkflowSubmissionDisplayIdentity } from "../../../jobQueue/workflowSubmissionQueueContracts";
import type {
  AssistantWorkspaceTranscriptDelta,
  AssistantWorkspaceTranscriptPage,
  AssistantWorkspaceTranscriptRegion,
  AssistantWorkspaceTranscriptMutationEvent,
} from "./assistantWorkspaceTranscriptPublication";

// Wire identity and field lists are single-sourced in the shared wire
// contract (imported by both this module and the sidebar page bundles);
// re-exported here to keep existing import sites compatible.
export {
  ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS,
  ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS,
  ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_PAYLOAD_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA,
  ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS,
  ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS,
} from "../../../shared/assistantWireContract";
import {
  parseAssistantPendingInteraction,
  type AssistantPendingInteraction,
} from "../../../shared/assistantInteractionContract";
import {
  parseUserInteractionBatchV1,
  type UserInteractionBatchV1,
} from "../../../shared/userInteractionContract";

// Shared wire identity types (AssistantWorkspaceOwner,
// AssistantWorkspacePublicationAck, ...) also live in the shared wire
// contract; re-exported here for the same compatibility reason.
export type {
  AssistantWorkspaceOwner,
  AssistantWorkspacePublicationAck,
  AssistantWorkspacePublicationAckStage,
  AssistantWorkspacePublicationSource,
} from "../../../shared/assistantWireContract";

import {
  ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS,
  ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS,
  ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS,
  ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA,
  ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS,
  ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS,
  isAssistantReplySubmission,
  assistantWorkspacePublicationPayloadKeys,
} from "../../../shared/assistantWireContract";

import type {
  AssistantWorkspaceOwner,
  AssistantWorkspacePublicationAck,
  AssistantWorkspacePublicationSource,
} from "../../../shared/assistantWireContract";

import type {
  AcpChatAction,
  AcpSkillsAction,
  PiConversationsAction,
  PiSkillRunsAction,
  SkillrunnerAction,
  AssistantWorkspaceActionPayloadMap,
} from "../../../shared/assistantActionContract";

export const ASSISTANT_WORKSPACE_PRESENTATION_FIELD_REGISTRY = {
  usage: { labelPath: "fields.usage" },
  backend: { labelPath: "fields.backend" },
  workflow: { labelPath: "fields.workflow" },
  skill: { labelPath: "fields.skill" },
  status: { labelPath: "fields.status" },
  "backend-status": { labelPath: "status.backend" },
  "apply-state": { labelPath: "status.apply" },
  "updated-at": { labelPath: "fields.updated" },
  conversation: { labelPath: "fields.conversation" },
  session: { labelPath: "fields.session" },
  recovery: { labelPath: "fields.remoteRestore" },
  workspace: { labelPath: "fields.workspace" },
  runtime: { labelPath: "fields.runtime" },
  model: { labelPath: "fields.model" },
  reasoning: { labelPath: "fields.reasoning" },
  "agent-version": { labelPath: "fields.agentVersion" },
} as const;

export type AssistantWorkspacePresentationFieldId =
  keyof typeof ASSISTANT_WORKSPACE_PRESENTATION_FIELD_REGISTRY;

export type AssistantWorkspaceActionScope =
  | "local"
  | "target-owner"
  | "selected-owner"
  | "navigation-group"
  | "global";

const ASSISTANT_WORKSPACE_ACTION_DEFINITIONS = {
  "open-context-drawer": {
    scope: "local",
    payloadKeys: [],
  },
  "close-context-drawer": {
    scope: "local",
    payloadKeys: [],
  },
  "open-details-drawer": {
    scope: "local",
    payloadKeys: [],
  },
  "close-details-drawer": {
    scope: "local",
    payloadKeys: [],
  },
  "request-owner-details": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "open-permission-request": {
    scope: "local",
    payloadKeys: [],
  },
  "close-permission-request": {
    scope: "local",
    payloadKeys: [],
  },
  "toggle-drawer-section": {
    scope: "local",
    payloadKeys: ["sectionId"],
  },
  "toggle-drawer-group": {
    scope: "local",
    payloadKeys: ["groupKey"],
  },
  "set-chat-display-mode": {
    scope: "local",
    payloadKeys: ["mode"],
  },
  "set-active-conversation": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "archive-conversation": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "restore-conversation": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "delete-conversation": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "rename-conversation": {
    scope: "selected-owner",
    payloadKeys: ["title"],
  },
  "compact-conversation": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "add-resource": {
    scope: "selected-owner",
    payloadKeys: ["kind"],
  },
  "remove-resource": {
    scope: "selected-owner",
    payloadKeys: ["resourceId"],
  },
  "select-run": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "select-task": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "archive-run": {
    scope: "target-owner",
    payloadKeys: [],
  },
  "cancel-queued-workflow-unit": {
    scope: "global",
    payloadKeys: ["queueId"],
  },
  "set-active-backend": {
    scope: "navigation-group",
    payloadKeys: ["groupId"],
  },
  "new-conversation": {
    scope: "navigation-group",
    payloadKeys: ["groupId"],
  },
  "open-backend-manager": {
    scope: "global",
    payloadKeys: [],
  },
  "open-auth-url": {
    scope: "global",
    payloadKeys: ["url"],
  },
  "close-sidebar": {
    scope: "global",
    payloadKeys: [],
  },
  "set-execution-display-mode": {
    scope: "global",
    payloadKeys: ["mode"],
  },
  "load-transcript-page": {
    scope: "selected-owner",
    payloadKeys: ["request"],
  },
  connect: {
    scope: "navigation-group",
    payloadKeys: ["groupId"],
  },
  disconnect: {
    scope: "selected-owner",
    payloadKeys: [],
  },
  cancel: {
    scope: "selected-owner",
    payloadKeys: [],
  },
  authenticate: {
    scope: "selected-owner",
    payloadKeys: ["methodId"],
  },
  "set-auto-approve-permissions": {
    scope: "selected-owner",
    payloadKeys: ["enabled"],
  },
  "send-prompt": {
    scope: "selected-owner",
    payloadKeys: ["message"],
  },
  "connect-run": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "disconnect-run": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "interrupt-run-turn": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "cancel-run": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "reply-run": {
    scope: "selected-owner",
    payloadKeys: ["message"],
  },
  "select-interaction-option": {
    scope: "selected-owner",
    payloadKeys: ["responseValue", "responseLabel"],
  },
  "submit-interaction-files": {
    scope: "selected-owner",
    payloadKeys: [
      "batchId",
      "questionId",
      "slotId",
      "baseRevision",
      "mutationId",
    ],
  },
  "auth-import-run": {
    scope: "selected-owner",
    payloadKeys: ["providerId", "files", "error"],
  },
  "resolve-permission": {
    scope: "selected-owner",
    payloadKeys: ["permissionRequestId", "outcome", "optionId"],
  },
  "resolve-elicitation": {
    scope: "selected-owner",
    payloadKeys: ["elicitationId", "outcome", "content"],
  },
  "set-mode": {
    scope: "selected-owner",
    payloadKeys: ["modeId"],
  },
  "set-model": {
    scope: "selected-owner",
    payloadKeys: ["modelId"],
  },
  "set-model-favorite": {
    scope: "selected-owner",
    payloadKeys: ["modelId", "favorite"],
  },
  "set-reasoning-effort": {
    scope: "selected-owner",
    payloadKeys: ["effortId"],
  },
  draft: {
    scope: "selected-owner",
    payloadKeys: [
      "batchId",
      "questionId",
      "baseRevision",
      "mutationId",
      "answer",
    ],
  },
  submit: {
    scope: "selected-owner",
    payloadKeys: ["batchId", "baseRevision", "mutationId", "answers"],
  },
  decline: {
    scope: "selected-owner",
    payloadKeys: ["batchId", "baseRevision", "mutationId"],
  },
  "copy-request-id": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "copy-diagnostics": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "open-diagnostics": {
    scope: "selected-owner",
    payloadKeys: ["failureId"],
  },
  "export-diagnostics": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "check-owner-recovery": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "continue-owner-recovery": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "enable-pi-skill-run-restart": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "disable-pi-skill-run-restart": {
    scope: "selected-owner",
    payloadKeys: [],
  },
  "open-workspace": {
    scope: "selected-owner",
    payloadKeys: [],
  },
} as const satisfies Record<
  string,
  {
    scope: AssistantWorkspaceActionScope;
    payloadKeys: readonly string[];
  }
>;

type AssistantWorkspaceSourcesForAction<
  Action extends keyof typeof ASSISTANT_WORKSPACE_ACTION_DEFINITIONS,
> = {
  [Source in AssistantWorkspaceSourceId]: Action extends (typeof ASSISTANT_WORKSPACE_SOURCE_REGISTRY)[Source]["actions"][number]
    ? Source
    : never;
}[AssistantWorkspaceSourceId];

// Source support is owned by the browser-safe registry; this table adds only
// action scope and payload contracts for the existing host/child protocol.
export const ASSISTANT_WORKSPACE_ACTION_REGISTRY = Object.fromEntries(
  Object.entries(ASSISTANT_WORKSPACE_ACTION_DEFINITIONS).map(
    ([action, definition]) => [
      action,
      {
        ...definition,
        sources: Object.values(ASSISTANT_WORKSPACE_SOURCE_REGISTRY)
          .filter((source) =>
            (source.actions as readonly string[]).includes(action),
          )
          .map((source) => source.id),
      },
    ],
  ),
) as unknown as {
  readonly [Action in keyof typeof ASSISTANT_WORKSPACE_ACTION_DEFINITIONS]: (typeof ASSISTANT_WORKSPACE_ACTION_DEFINITIONS)[Action] & {
    readonly sources: readonly AssistantWorkspaceSourcesForAction<Action>[];
  };
};

export type AssistantWorkspaceAction =
  keyof typeof ASSISTANT_WORKSPACE_ACTION_REGISTRY;

// ---------------------------------------------------------------------------
// Compile-time drift guards between the runtime action registry above and the
// shared action payload contract (src/shared/assistantActionContract.ts).
// Type-level assertions only; they emit no runtime code and fail tsc when the
// registry and the contract fall out of sync.
// ---------------------------------------------------------------------------

type AssistantWorkspaceContractIsEqual<Left, Right> =
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2
    ? true
    : false;

type AssistantWorkspaceContractAssert<Check extends true> = Check;

type AssistantWorkspaceRegistryActionsForSource<
  Source extends AssistantWorkspacePublicationSource,
> = {
  [Action in AssistantWorkspaceAction]: Source extends (typeof ASSISTANT_WORKSPACE_ACTION_REGISTRY)[Action]["sources"][number]
    ? Action
    : never;
}[AssistantWorkspaceAction];

type AssistantWorkspaceActionPayloadKeyDrift = {
  [Action in AssistantWorkspaceAction]: AssistantWorkspaceContractIsEqual<
    keyof AssistantWorkspaceActionPayloadMap[Action],
    (typeof ASSISTANT_WORKSPACE_ACTION_REGISTRY)[Action]["payloadKeys"][number]
  > extends true
    ? never
    : Action;
}[AssistantWorkspaceAction];

// The payload map must cover the registry vocabulary one-for-one.
export type _AssistantWorkspaceActionVocabularyGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      keyof AssistantWorkspaceActionPayloadMap,
      AssistantWorkspaceAction
    >
  >;

// Each payload entry's keys must equal the registry payloadKeys exactly.
export type _AssistantWorkspaceActionPayloadKeysGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      AssistantWorkspaceActionPayloadKeyDrift,
      never
    >
  >;

// The contract's per-source action subsets must equal the registry sources.
export type _AssistantWorkspaceAcpChatActionSubsetGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      AcpChatAction,
      AssistantWorkspaceRegistryActionsForSource<"acp-chat">
    >
  >;

export type _AssistantWorkspaceAcpSkillsActionSubsetGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      AcpSkillsAction,
      AssistantWorkspaceRegistryActionsForSource<"acp-skills">
    >
  >;

export type _AssistantWorkspaceSkillrunnerActionSubsetGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      SkillrunnerAction,
      AssistantWorkspaceRegistryActionsForSource<"skillrunner">
    >
  >;

export type _AssistantWorkspacePiConversationsActionSubsetGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      PiConversationsAction,
      AssistantWorkspaceRegistryActionsForSource<"pi-conversations">
    >
  >;

export type _AssistantWorkspacePiSkillRunsActionSubsetGuard =
  AssistantWorkspaceContractAssert<
    AssistantWorkspaceContractIsEqual<
      PiSkillRunsAction,
      AssistantWorkspaceRegistryActionsForSource<"pi-skill-runs">
    >
  >;

export type AssistantWorkspacePublicationKind =
  | "owner-navigation"
  | "service-status"
  | "owner-control"
  | "message-counts"
  | "transcript"
  | "plan"
  | "permission"
  | "composer"
  | "owner-presentation"
  | "owner-details";

export type AssistantWorkspaceUnownedScope = {
  source: AssistantWorkspacePublicationSource;
  ownerKey: null;
};

export type AssistantWorkspacePublicationOwner =
  | AssistantWorkspaceOwner
  | AssistantWorkspaceUnownedScope;

export type AssistantWorkspacePublicationForm = "region" | "snapshot" | "delta";

export type AssistantWorkspacePublicationCause =
  | "initialization"
  | "activation"
  | "owner-switch"
  | "page-request"
  | "steady-state"
  | "rebase"
  | "diagnostic";

export type AssistantWorkspaceServiceStatus = {
  items: Array<{
    serviceId: "acp-connection" | "host-bridge" | "pi-runtime-capacity";
    label: string;
    status: string;
    available: boolean;
    message: string | null;
  }>;
};

/**
 * Read-only banner badges projected host-side (currently SkillRunner only;
 * ACP sources publish `null`). `control` carries the eight-state interaction
 * badge (approval/auth/input/preparing/submitting/read-only/streaming/
 * unavailable); `autoReply` carries the auto-reply observer badge with the
 * countdown seconds and progress. Value/label localization stays a sidebar
 * concern: only the state token, tone, and raw title text cross the wire.
 */
export type AssistantWorkspaceOwnerBadges = {
  control: {
    state: string;
    tone: string;
    title: string | null;
  } | null;
  autoReply: {
    active: boolean;
    remainingSeconds: number | null;
    progressPercent: number | null;
  } | null;
};

export type AssistantWorkspaceOwnerControl = {
  replySubmission:
    | import("../../../shared/assistantWireContract").AssistantReplySubmission
    | null;
  status: string;
  busy: boolean;
  hint: {
    kind:
      | "hidden"
      | "auth"
      | "running"
      | "repairing"
      | "waiting_user"
      | "completed"
      | "canceled"
      | "disconnected"
      | "error"
      | "notice";
    message: string | null;
  };
  interaction: AssistantPendingInteraction | null;
  elicitation?:
    | import("../../../shared/assistantInteractionContract").AssistantElicitationForm
    | null;
  connection: {
    status: string;
    sessionAvailable: boolean;
    connected: boolean;
    canConnect: boolean;
    canDisconnect: boolean;
  };
  execution: {
    canCancel: boolean;
    canInterrupt: boolean;
  };
  authentication: {
    required: boolean;
    canAuthenticate: boolean;
    methodId: string | null;
    methods?: Array<{ id: string; name: string; description?: string }>;
  };
  permissionPolicy: {
    autoApprove: boolean;
    canSetAutoApprove: boolean;
  };
  badges: AssistantWorkspaceOwnerBadges | null;
};

export type AssistantWorkspaceMessageCounts = {
  counts: AssistantMessageCountsSnapshot | null;
};

export type AssistantWorkspaceQueuedNavigationEntry = {
  queueId: string;
  groupId: string;
  label: string;
  subtitle: string | null;
  groupLabel: string | null;
  updatedAt: string | null;
  canCancel: boolean;
  submission: WorkflowSubmissionDisplayIdentity | null;
  resumptionPending: boolean;
};

/**
 * One owner row in a source's navigation drawer. Shared by the active
 * entries list and the optional archivedEntries list; the lifecycle and
 * restore/delete flags are optional so existing sources stay valid.
 */
export type AssistantWorkspaceNavigationEntry = {
  owner: AssistantWorkspaceOwner;
  groupId: string | null;
  label: string;
  subtitle: string | null;
  description: string | null;
  groupLabel: string | null;
  status: string;
  backendStatus: string | null;
  applyState: string | null;
  attention: string | null;
  updatedAt: string | null;
  messageCount: number;
  canArchive: boolean;
  /** Whether an archived owner may be restored (Pi Conversations). */
  canRestore?: boolean;
  /** Whether an archived owner may be permanently deleted (Pi Conversations). */
  canDelete?: boolean;
  /** Owner lifecycle token (active | archived | deleting | cleanup_pending). */
  lifecycle?: string | null;
  submission: WorkflowSubmissionDisplayIdentity | null;
  resumptionPending: boolean;
};

export type AssistantWorkspaceOwnerNavigation = {
  selectedOwner: AssistantWorkspaceOwner | null;
  selectedGroupId: string | null;
  groups: Array<{
    groupId: string;
    label: string;
    status: string;
    /**
     * Localized reason shown inside a disabled (backend-unreachable) drawer
     * group; null for reachable groups. Resolved host-side because it
     * interpolates the backend display name.
     */
    disabledReason: string | null;
  }>;
  entries: AssistantWorkspaceNavigationEntry[];
  /**
   * Archived owners for sources that expose an archived list (Pi
   * Conversations). The source owner count counts the active entries only.
   */
  archivedEntries?: AssistantWorkspaceNavigationEntry[];
  queuedEntries: AssistantWorkspaceQueuedNavigationEntry[];
  canCreateOwner: boolean;
  /**
   * Drawer-level notice (e.g. the SkillRunner panel history truncation
   * hint), resolved host-side; null when there is nothing to show.
   */
  notice: string | null;
};

export type AssistantWorkspacePlanEntry = {
  itemId: string;
  content: string;
  priority: string | null;
  status: string | null;
};

export type AssistantWorkspacePlan = {
  items: AssistantWorkspacePlanEntry[];
};

export type AssistantWorkspacePermissionRequest = {
  requestId: string;
  approvalKind: "acp-tool" | "zotero-write" | "pi-tool";
  title: string;
  summary: string;
  tool: {
    title: string;
    callId: string | null;
  };
  review: {
    requestedAt: string | null;
    command: string | null;
    preview: string | null;
  };
  options: Array<{
    optionId: string;
    label: string;
    description: string | null;
  }>;
};

export type AssistantWorkspacePermission = {
  request: AssistantWorkspacePermissionRequest | null;
};

function boundedPermissionText(value: unknown, limit: number) {
  const normalized = String(value || "").trim();
  return normalized ? normalized.slice(0, limit) : null;
}

export function projectAssistantWorkspacePermissionRequest(
  value: unknown,
): AssistantWorkspacePermissionRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const requestId = boundedPermissionText(source.requestId, 512);
  if (!requestId) return null;
  const sourceId = String(source.source || "").trim();
  const approvalKind =
    source.approvalKind === "zotero-write" ||
    (typeof source.approvalKind === "undefined" &&
      ["zotero-mcp-write", "host-bridge-cli", "host-bridge"].includes(sourceId))
      ? ("zotero-write" as const)
      : ("acp-tool" as const);
  let command: string | null = null;
  let preview: string | null = null;
  const detail = boundedPermissionText(source.detail, 12_000);
  if (detail) {
    try {
      const parsed = JSON.parse(detail) as Record<string, unknown>;
      command = boundedPermissionText(
        typeof parsed.command === "string"
          ? parsed.command
          : Array.isArray(parsed.command)
            ? parsed.command.join(" ")
            : null,
        4_000,
      );
      preview = boundedPermissionText(
        parsed.preview || parsed.diff || parsed.summary,
        12_000,
      );
    } catch {
      preview = detail;
    }
  }
  return {
    requestId,
    approvalKind,
    title:
      boundedPermissionText(source.toolTitle, 512) ||
      boundedPermissionText(source.summary, 512) ||
      requestId,
    summary: boundedPermissionText(source.summary, 1_000) || "",
    tool: {
      title:
        boundedPermissionText(source.toolTitle, 512) ||
        boundedPermissionText(source.summary, 512) ||
        requestId,
      callId: boundedPermissionText(source.toolCallId, 512),
    },
    review: {
      requestedAt: boundedPermissionText(source.requestedAt, 128),
      command,
      preview,
    },
    options: (Array.isArray(source.options) ? source.options : []).map(
      (option) => {
        const entry = option as Record<string, unknown>;
        return {
          optionId: String(entry.optionId || ""),
          label: String(entry.name || entry.label || entry.optionId || ""),
          description: boundedPermissionText(entry.description, 1_000),
        };
      },
    ),
  };
}

export type AssistantWorkspaceComposer = {
  reply: {
    status: "enabled" | "disabled" | "busy" | "cancelling" | "submitting";
  };
  /**
   * Mode/model/reasoning selectors. Null for sources whose composer has no
   * runtime option groups (SkillRunner), so the child renders no disabled
   * placeholder dropdowns.
   */
  runtimeOptions: {
    mode: AssistantWorkspaceOptionGroup;
    model: AssistantWorkspaceModelOptionGroup;
    reasoningEffort: AssistantWorkspaceOptionGroup;
  } | null;
  /**
   * One-send composer resources (Pi Conversations only). Absent or null for
   * sources whose composer carries no explicit resources; the child then
   * renders no resource chips and no Add resources menu.
   */
  resources?: AssistantWorkspaceComposerResource[] | null;
  /**
   * Bounded structured errors from a failed local resource add or send (Pi
   * Conversations). The child renders these inline; raw thrown text never
   * crosses the wire.
   */
  errors?: AssistantWorkspaceComposerError[] | null;
  /**
   * Monotonic admission counter for the selected owner (Pi Conversations):
   * incremented once per durably admitted turn. The child clears the composer
   * draft only when this increases, so a preflight "busy" state never clears a
   * draft that was never admitted.
   */
  sendAdmissionRevision?: number | null;
  /**
   * Versioned multi-question interaction batch (Pi Skill Runs). Present while
   * the Reply region replaces the ordinary composer with the one-question-at-
   * a-time flow; absent or null for every other composer state. The singular
   * owner-control \`interaction\` DTO is unchanged.
   */
  interactionBatch?: UserInteractionBatchV1 | null;
};

/** A bounded, structured composer error surfaced in the shared composer. */
export type AssistantWorkspaceComposerError = {
  code: string;
  message: string;
};

/**
 * A single one-send composer resource chip. Only the owner-facing summary
 * crosses the wire: materialized file paths and Zotero objects never do.
 */
export type AssistantWorkspaceComposerResource = {
  resourceId: string;
  kind: "selection" | "file";
  label: string;
  detail: string | null;
  status: "ready" | "unavailable";
};

export type AssistantWorkspaceOption = {
  optionId: string;
  label: string;
  description: string | null;
};

export type AssistantWorkspaceOptionGroup = {
  selectedOptionId: string | null;
  options: AssistantWorkspaceOption[];
  enabled: boolean;
};

export type AssistantWorkspaceModelOptionGroup = Omit<
  AssistantWorkspaceOptionGroup,
  "options"
> & {
  options: Array<
    AssistantWorkspaceOption & {
      providerId: string | null;
      providerLabel: string | null;
      modelIdentifier: string;
      favorite: boolean;
    }
  >;
};

export function projectAssistantWorkspaceModelOptionGroup(
  options:
    | ReadonlyArray<{
        id: string;
        label: string;
        description?: string | null;
        providerId?: string;
        providerLabel?: string;
        modelIdentifier?: string;
      }>
    | undefined,
  selectedOptionId: string | null | undefined,
  enabled: boolean,
  favorites: ReadonlySet<string>,
): AssistantWorkspaceModelOptionGroup {
  return {
    selectedOptionId: selectedOptionId || null,
    enabled,
    options: (options || []).map((option) => ({
      optionId: option.id,
      label: option.label,
      description: option.description || null,
      providerId: option.providerId || null,
      providerLabel: option.providerLabel || option.providerId || null,
      modelIdentifier: option.modelIdentifier || option.id,
      favorite: favorites.has(option.id),
    })),
  };
}

export function projectAssistantWorkspaceOptionGroup(
  options:
    | ReadonlyArray<{
        id: string;
        label: string;
        description?: string | null;
      }>
    | undefined,
  selectedOptionId: string | null | undefined,
  enabled: boolean,
): AssistantWorkspaceOptionGroup {
  return {
    selectedOptionId: selectedOptionId || null,
    options: (options || []).map((option) => ({
      optionId: option.id,
      label: option.label,
      description: option.description || null,
    })),
    enabled,
  };
}

export type AssistantWorkspaceOwnerPresentation = {
  title: string;
  subtitle: string | null;
  description: string | null;
  notice: {
    tone: "info" | "warning" | "danger";
    text: string;
  } | null;
  metadata: Array<{
    fieldId: AssistantWorkspacePresentationFieldId;
    value: string;
  }>;
  usage: {
    used: number;
    limit: number;
    costText: string | null;
  } | null;
};

/**
 * Canonical owner-details action vocabulary. The details drawer renders one
 * button per listed action; the runtime allowlist and the type share this
 * array so a source cannot publish an action the host will not route.
 */
export const ASSISTANT_WORKSPACE_DETAILS_ACTIONS = [
  "copy-id",
  "copy-diagnostics",
  "open-diagnostics",
  "export-diagnostics",
  "open-workspace",
  "compact-conversation",
  "rename-conversation",
  "archive-conversation",
  "restore-conversation",
  "delete-conversation",
  "check-owner-recovery",
  "continue-owner-recovery",
  "enable-pi-skill-run-restart",
  "disable-pi-skill-run-restart",
] as const;

export type AssistantWorkspaceDetailsAction =
  (typeof ASSISTANT_WORKSPACE_DETAILS_ACTIONS)[number];

export const ASSISTANT_WORKSPACE_DETAILS_SECTION_REGISTRY = {
  session: { labelPath: "details.session" },
  paths: { labelPath: "details.paths" },
  diagnostics: { labelPath: "details.diagnostics" },
  "run-paths": { labelPath: "details.runPaths" },
  runner: { labelPath: "details.runner" },
  validation: { labelPath: "details.validation" },
  "runtime-dependencies": { labelPath: "details.runtimeDependencies" },
  "output-revisions": { labelPath: "details.outputRevisions" },
  "runtime-logs": { labelPath: "details.runtimeLogs" },
  "result-json": { labelPath: "details.resultJson" },
  run: { labelPath: "details.run" },
  "deferred-apply": { labelPath: "fields.deferredApply" },
  pending: { labelPath: "details.pending" },
  "conversation-summary": { labelPath: "details.conversationSummary" },
  "revision-summary": { labelPath: "details.revisionSummary" },
  usage: { labelPath: "details.usage" },
} as const;

export type AssistantWorkspaceDetailsSectionId =
  keyof typeof ASSISTANT_WORKSPACE_DETAILS_SECTION_REGISTRY;

export const ASSISTANT_WORKSPACE_DETAILS_FIELD_REGISTRY = {
  "input-tokens": { labelPath: "fields.inputTokens" },
  "output-tokens": { labelPath: "fields.outputTokens" },
  cost: { labelPath: "fields.cost" },
  target: { labelPath: "fields.target" },
  agent: { labelPath: "fields.agent" },
  "agent-version": { labelPath: "fields.agentVersion" },
  session: { labelPath: "fields.session" },
  "remote-session": { labelPath: "fields.remoteSession" },
  "remote-restore": { labelPath: "fields.remoteRestore" },
  "stop-reason": { labelPath: "fields.stopReason" },
  workspace: { labelPath: "fields.workspace" },
  "host-context": { labelPath: "fields.hostContext" },
  diagnostics: { labelPath: "details.recentDiagnostics" },
  command: { labelPath: "fields.command" },
  stderr: { labelPath: "fields.stderr" },
  "last-error": { labelPath: "fields.lastError" },
  "prerequisite-error": { labelPath: "fields.prerequisiteError" },
  runtime: { labelPath: "fields.runtime" },
  "input-manifest": { labelPath: "fields.inputManifest" },
  "result-artifact": { labelPath: "fields.resultArtifact" },
  backend: { labelPath: "fields.backend" },
  "agent-family": { labelPath: "fields.agentFamily" },
  mode: { labelPath: "fields.mode" },
  model: { labelPath: "fields.model" },
  reasoning: { labelPath: "fields.reasoning" },
  "raw-model": { labelPath: "fields.rawModel" },
  skill: { labelPath: "fields.skill" },
  "skill-roots": { labelPath: "fields.skillRoots" },
  "validation-status": { labelPath: "fields.validationStatus" },
  "repair-rounds": { labelPath: "fields.repairRounds" },
  "validation-errors": { labelPath: "fields.validationErrors" },
  "run-error": { labelPath: "fields.runError" },
  "conversation-error": { labelPath: "fields.conversationError" },
  "conversation-state": { labelPath: "fields.conversationState" },
  "apply-result": { labelPath: "fields.applyResult" },
  "applied-at": { labelPath: "fields.appliedAt" },
  "dependency-status": { labelPath: "fields.dependencyStatus" },
  dependencies: { labelPath: "fields.dependencies" },
  "dependency-error": { labelPath: "fields.dependencyError" },
  "revision-count": { labelPath: "fields.revisionCount" },
  "repair-round": { labelPath: "fields.repairRound" },
  "replacement-reason": { labelPath: "fields.replacementReason" },
  "candidate-preview": { labelPath: "fields.candidatePreview" },
  logs: { labelPath: "fields.logs" },
  "result-json": { labelPath: "details.resultJson" },
  title: { labelPath: "fields.title" },
  "request-id": { labelPath: "fields.requestId" },
  "usage-main": { labelPath: "fields.usageMain" },
  "usage-title": { labelPath: "fields.usageTitle" },
  "usage-compaction": { labelPath: "fields.usageCompaction" },
  "task-key": { labelPath: "fields.taskKey" },
  status: { labelPath: "fields.status" },
  terminal: { labelPath: "fields.terminal" },
  waiting: { labelPath: "fields.waiting" },
  engine: { labelPath: "fields.engine" },
  updated: { labelPath: "fields.updated" },
  loading: { labelPath: "fields.loading" },
  error: { labelPath: "fields.error" },
  "apply-attempt": { labelPath: "fields.applyAttempt" },
  "apply-max-attempt": { labelPath: "fields.applyMaxAttempt" },
  "apply-next-retry": { labelPath: "fields.applyNextRetry" },
  messages: { labelPath: "fields.messages" },
  "latest-timestamp": { labelPath: "fields.latestTimestamp" },
  "latest-kind": { labelPath: "fields.latestKind" },
  count: { labelPath: "fields.count" },
  latest: { labelPath: "fields.latest" },
  "pending-interaction": { labelPath: "fields.pendingInteraction" },
  "pending-kind": { labelPath: "fields.pendingKind" },
  "pending-prompt": { labelPath: "fields.pendingPrompt" },
  "pending-options": { labelPath: "fields.pendingOptions" },
  "pending-required-fields": { labelPath: "fields.pendingRequiredFields" },
  "auth-session": { labelPath: "fields.authSession" },
  "auth-provider": { labelPath: "fields.authProvider" },
  "auth-phase": { labelPath: "fields.authPhase" },
  "auth-engine": { labelPath: "fields.authEngine" },
  "auth-methods": { labelPath: "fields.authMethods" },
  "auth-challenge": { labelPath: "fields.authChallenge" },
  "auth-error": { labelPath: "fields.authError" },
} as const;

export type AssistantWorkspaceDetailsFieldId =
  keyof typeof ASSISTANT_WORKSPACE_DETAILS_FIELD_REGISTRY;

export type AssistantWorkspaceOwnerDetails = {
  failureId?: string;
  status: "ready" | "failed";
  title: string;
  subtitle: string | null;
  sections: Array<{
    sectionId: AssistantWorkspaceDetailsSectionId;
    collapsed: boolean;
    items: Array<{
      fieldId: AssistantWorkspaceDetailsFieldId;
      value: string;
      format: "text" | "path" | "code" | "json";
    }>;
  }>;
  actions: AssistantWorkspaceDetailsAction[];
  error: { code: string; message: string } | null;
};

export type AssistantWorkspacePublicationPayload =
  | AssistantWorkspaceServiceStatus
  | AssistantWorkspaceOwnerControl
  | AssistantWorkspaceMessageCounts
  | AssistantWorkspaceOwnerNavigation
  | AssistantWorkspacePlan
  | AssistantWorkspacePermission
  | AssistantWorkspaceComposer
  | AssistantWorkspaceOwnerPresentation
  | AssistantWorkspaceOwnerDetails
  | AssistantWorkspaceTranscriptRegion
  | AssistantWorkspaceTranscriptDelta;

export type AssistantWorkspacePublicationPayloadByKind = {
  "owner-navigation": AssistantWorkspaceOwnerNavigation;
  "service-status": AssistantWorkspaceServiceStatus;
  "owner-control": AssistantWorkspaceOwnerControl;
  "message-counts": AssistantWorkspaceMessageCounts;
  transcript:
    | AssistantWorkspaceTranscriptRegion
    | AssistantWorkspaceTranscriptDelta;
  plan: AssistantWorkspacePlan;
  permission: AssistantWorkspacePermission;
  composer: AssistantWorkspaceComposer;
  "owner-presentation": AssistantWorkspaceOwnerPresentation;
  "owner-details": AssistantWorkspaceOwnerDetails;
};

export type AssistantWorkspaceRegionScope = "source" | "owner";
export type AssistantWorkspaceManagedRegion =
  | "navigation"
  | "services"
  | "toolbar"
  | "banner"
  | "message-counts"
  | "transcript"
  | "plan"
  | "hint"
  | "permission"
  | "composer"
  | "context-drawer"
  | "details-drawer";

export const ASSISTANT_WORKSPACE_REGION_REGISTRY = {
  "owner-navigation": {
    scope: "source",
    form: "region",
    browserStateKey: "navigation",
    managedRegions: ["navigation", "banner", "context-drawer"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  "service-status": {
    scope: "source",
    form: "region",
    browserStateKey: "services",
    managedRegions: ["services", "banner"],
    sources: ["pi-conversations", "acp-chat", "pi-skill-runs", "acp-skills"],
  },
  "owner-control": {
    scope: "owner",
    form: "region",
    browserStateKey: "control",
    managedRegions: ["toolbar", "banner", "hint", "composer"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  "message-counts": {
    scope: "owner",
    form: "region",
    browserStateKey: "messageCounts",
    managedRegions: ["message-counts"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  transcript: {
    scope: "owner",
    form: "transcript",
    browserStateKey: "transcript",
    managedRegions: ["transcript"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  plan: {
    scope: "owner",
    form: "region",
    browserStateKey: "plan",
    managedRegions: ["plan"],
    sources: ["pi-conversations", "acp-chat", "pi-skill-runs", "acp-skills"],
  },
  permission: {
    scope: "owner",
    form: "region",
    browserStateKey: "permission",
    managedRegions: ["hint", "permission", "composer"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  composer: {
    scope: "owner",
    form: "region",
    browserStateKey: "composer",
    managedRegions: ["composer"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  "owner-presentation": {
    scope: "owner",
    form: "region",
    browserStateKey: "presentation",
    managedRegions: ["banner"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
  "owner-details": {
    scope: "owner",
    form: "region",
    browserStateKey: "details",
    managedRegions: ["details-drawer"],
    sources: [
      "pi-conversations",
      "acp-chat",
      "pi-skill-runs",
      "acp-skills",
      "skillrunner",
    ],
  },
} as const satisfies Record<
  AssistantWorkspacePublicationKind,
  {
    scope: AssistantWorkspaceRegionScope;
    form: "region" | "transcript";
    browserStateKey: string;
    managedRegions: readonly AssistantWorkspaceManagedRegion[];
    sources: readonly AssistantWorkspacePublicationSource[];
  }
>;

export const ASSISTANT_WORKSPACE_PUBLICATION_KINDS = Object.freeze(
  Object.keys(
    ASSISTANT_WORKSPACE_REGION_REGISTRY,
  ) as AssistantWorkspacePublicationKind[],
);

export type AssistantWorkspaceSelectionPhase =
  | "idle"
  | "loading"
  | "ready"
  | "failed";

export type AssistantWorkspaceCanonicalBrowserState = {
  source: AssistantWorkspacePublicationSource;
  navigation: AssistantWorkspaceOwnerNavigation;
  services: AssistantWorkspaceServiceStatus;
  selection: {
    owner: AssistantWorkspaceOwner | null;
    phase: AssistantWorkspaceSelectionPhase;
    control: AssistantWorkspaceOwnerControl | null;
    messageCounts: AssistantWorkspaceMessageCounts | null;
    transcript: AssistantWorkspaceTranscriptRegion;
    plan: AssistantWorkspacePlan | null;
    permission: AssistantWorkspacePermission | null;
    composer: AssistantWorkspaceComposer | null;
    presentation: AssistantWorkspaceOwnerPresentation | null;
    details: AssistantWorkspaceOwnerDetails | null;
  };
};

type AssistantWorkspacePublicationCommon = {
  schema: typeof ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA;
  publicationId: string;
  owner: AssistantWorkspacePublicationOwner;
  publicationCause: AssistantWorkspacePublicationCause;
  regionRevision: number;
  deliverySequence: number;
};

type AssistantWorkspaceTranscriptPublication =
  AssistantWorkspacePublicationCommon &
    (
      | {
          publicationKind: "transcript";
          publicationForm: "snapshot";
          payload: AssistantWorkspaceTranscriptRegion;
        }
      | {
          publicationKind: "transcript";
          publicationForm: "delta";
          payload: AssistantWorkspaceTranscriptDelta;
        }
    );

type AssistantWorkspaceNonTranscriptPublication = {
  [K in Exclude<
    AssistantWorkspacePublicationKind,
    "transcript"
  >]: AssistantWorkspacePublicationCommon & {
    publicationKind: K;
    publicationForm: "region";
    payload: AssistantWorkspacePublicationPayloadByKind[K];
  };
}[Exclude<AssistantWorkspacePublicationKind, "transcript">];

export type AssistantWorkspacePublication =
  | AssistantWorkspaceTranscriptPublication
  | AssistantWorkspaceNonTranscriptPublication;

type AssistantWorkspaceOwnedRegionDomainChange = {
  [K in Exclude<
    AssistantWorkspacePublicationKind,
    "transcript" | "owner-navigation" | "service-status"
  >]: {
    owner: AssistantWorkspaceOwner;
    kind: K;
    cause: AssistantWorkspacePublicationCause;
    payload: AssistantWorkspacePublicationPayloadByKind[K];
    force?: boolean;
  };
}[Exclude<
  AssistantWorkspacePublicationKind,
  "transcript" | "owner-navigation" | "service-status"
>];

export type AssistantWorkspaceDomainChange =
  | AssistantWorkspaceOwnedRegionDomainChange
  | {
      owner: AssistantWorkspacePublicationOwner;
      kind: "owner-navigation" | "service-status";
      cause: AssistantWorkspacePublicationCause;
      payload:
        | AssistantWorkspaceOwnerNavigation
        | AssistantWorkspaceServiceStatus;
      force?: boolean;
    }
  | {
      owner: AssistantWorkspaceOwner;
      kind: "transcript";
      cause: AssistantWorkspacePublicationCause;
      transcript: {
        form: "snapshot";
        region: AssistantWorkspaceTranscriptRegion;
      };
      force?: boolean;
    }
  | {
      owner: AssistantWorkspaceOwner;
      kind: "transcript";
      cause: "steady-state";
      transcript: {
        form: "mutations";
        events: readonly AssistantWorkspaceTranscriptMutationEvent[];
        sourceEventSeq: number;
        visibility: "live" | "boundary" | "silent";
      };
    };

export type AssistantWorkspacePublicationLifecycle = {
  publicationId: string;
  state: "pending" | "render-complete" | "rejected";
  reason: AssistantWorkspacePublicationAck["reason"];
  failure: AssistantWorkspacePublicationAck["failure"];
};

export type AssistantWorkspacePublicationBarrier = {
  source: AssistantWorkspacePublicationSource;
  publicationId: string;
  deliverySequence: number;
};

export type AssistantWorkspaceDomainMapping = Record<
  AssistantWorkspacePublicationKind,
  AssistantWorkspacePublicationKind | "not-applicable"
>;

export const ACP_CHAT_WORKSPACE_DOMAIN_MAPPING = {
  "owner-navigation": "owner-navigation",
  "service-status": "service-status",
  "owner-control": "owner-control",
  "message-counts": "message-counts",
  transcript: "transcript",
  plan: "plan",
  permission: "permission",
  composer: "composer",
  "owner-presentation": "owner-presentation",
  "owner-details": "owner-details",
} satisfies AssistantWorkspaceDomainMapping;

export const ACP_SKILLS_WORKSPACE_DOMAIN_MAPPING = {
  "owner-navigation": "owner-navigation",
  "service-status": "service-status",
  "owner-control": "owner-control",
  "message-counts": "message-counts",
  transcript: "transcript",
  plan: "plan",
  permission: "permission",
  composer: "composer",
  "owner-presentation": "owner-presentation",
  "owner-details": "owner-details",
} satisfies AssistantWorkspaceDomainMapping;

// SkillRunner has no plan surface and reports backend health through the
// banner rather than service-status (design Decision 3 of
// openspec/changes/2026-07-21-assistant-workspace-skillrunner-convergence).
export const SKILLRUNNER_WORKSPACE_DOMAIN_MAPPING = {
  "owner-navigation": "owner-navigation",
  "service-status": "not-applicable",
  "owner-control": "owner-control",
  "message-counts": "message-counts",
  transcript: "transcript",
  plan: "not-applicable",
  permission: "permission",
  composer: "composer",
  "owner-presentation": "owner-presentation",
  "owner-details": "owner-details",
} satisfies AssistantWorkspaceDomainMapping;

export function createAcpChatWorkspaceOwner(
  backendIdRaw: unknown,
  conversationIdRaw: unknown,
): Extract<AssistantWorkspaceOwner, { source: "acp-chat" }> {
  const backendId = String(backendIdRaw || "").trim();
  const conversationId = String(conversationIdRaw || "").trim();
  if (!backendId || !conversationId) {
    throw new Error("assistant-workspace-chat-owner-required");
  }
  return {
    source: "acp-chat",
    ownerKey: `${backendId}\n${conversationId}`,
    backendId,
    conversationId,
  };
}

export function createAcpSkillsWorkspaceOwner(
  requestIdRaw: unknown,
): Extract<AssistantWorkspaceOwner, { source: "acp-skills" }> {
  const requestId = String(requestIdRaw || "").trim();
  if (!requestId) {
    throw new Error("assistant-workspace-skills-owner-required");
  }
  return { source: "acp-skills", ownerKey: requestId, requestId };
}

/**
 * SkillRunner owner identity is request-scoped (design Decision 1 of
 * openspec/changes/2026-07-21-assistant-workspace-skillrunner-convergence):
 * the owner key is the assigned request id and falls back to the run key for
 * unassigned local runs. A late request-id assignment therefore surfaces as
 * an owner switch. The run key is always known locally and is required.
 */
export function createSkillRunnerWorkspaceOwner(args: {
  requestId?: unknown;
  runKey?: unknown;
}): Extract<AssistantWorkspaceOwner, { source: "skillrunner" }> {
  const requestId = String(args.requestId || "").trim() || null;
  const runKey = String(args.runKey || "").trim();
  if (!runKey) {
    throw new Error("assistant-workspace-skillrunner-owner-required");
  }
  return {
    source: "skillrunner",
    ownerKey: requestId || runKey,
    requestId,
    runKey,
  };
}

export function createAssistantWorkspaceUnownedScope(
  source: AssistantWorkspacePublicationSource,
): AssistantWorkspaceUnownedScope {
  return { source, ownerKey: null };
}

export function createIdleTranscriptRegion(): AssistantWorkspaceTranscriptRegion {
  return {
    owner: null,
    status: "idle",
    error: null,
    page: null,
    transcriptRevision: 0,
  };
}

export function createLoadingTranscriptRegion(
  owner: AssistantWorkspaceOwner,
  transcriptRevision = 0,
): AssistantWorkspaceTranscriptRegion {
  return {
    owner,
    status: "loading",
    error: null,
    page: null,
    transcriptRevision,
  };
}

export function createReadyTranscriptRegion(
  owner: AssistantWorkspaceOwner,
  page: AssistantWorkspaceTranscriptPage,
  transcriptRevision: number,
): AssistantWorkspaceTranscriptRegion {
  return { owner, status: "ready", error: null, page, transcriptRevision };
}

export function createFailedTranscriptRegion(
  owner: AssistantWorkspaceOwner,
  error: { code: string; message: string },
  transcriptRevision = 0,
): AssistantWorkspaceTranscriptRegion {
  return {
    owner,
    status: "failed",
    error,
    page: null,
    transcriptRevision,
  };
}

export function assertAssistantWorkspacePublication(
  value: unknown,
): asserts value is AssistantWorkspacePublication {
  assertWireValue(value, "publication");
  const publication = value as Partial<AssistantWorkspacePublication>;
  assertExactObjectKeys(
    publication,
    ASSISTANT_WORKSPACE_PUBLICATION_ENVELOPE_KEYS,
    "assistant-workspace-publication-envelope",
  );
  if (publication.schema !== ASSISTANT_WORKSPACE_PUBLICATION_SCHEMA) {
    throw new Error("assistant-workspace-publication-schema");
  }
  if (!String(publication.publicationId || "").trim()) {
    throw new Error("assistant-workspace-publication-id");
  }
  if (!publication.owner) {
    throw new Error("assistant-workspace-publication-owner");
  }
  const owner = publication.owner;
  if (
    owner.source !== "pi-conversations" &&
    owner.source !== "acp-chat" &&
    owner.source !== "pi-skill-runs" &&
    owner.source !== "acp-skills" &&
    owner.source !== "skillrunner"
  ) {
    throw new Error("assistant-workspace-publication-owner-source");
  }
  const unowned = owner.ownerKey === null;
  if (unowned) {
    assertExactObjectKeys(
      owner,
      ["source", "ownerKey"],
      "assistant-workspace-publication-owner-invariant",
    );
  } else if (owner.source === "acp-chat") {
    if (
      !("backendId" in owner) ||
      !owner.backendId ||
      !owner.conversationId ||
      owner.ownerKey !== `${owner.backendId}\n${owner.conversationId}`
    ) {
      throw new Error("assistant-workspace-publication-owner-invariant");
    }
  } else if (owner.source === "acp-skills") {
    if (
      !("requestId" in owner) ||
      !owner.requestId ||
      owner.ownerKey !== owner.requestId
    ) {
      throw new Error("assistant-workspace-publication-owner-invariant");
    }
  } else if (owner.source === "pi-conversations") {
    assertExactObjectKeys(
      owner,
      ["source", "ownerKey", "conversationId"],
      "assistant-workspace-publication-owner-invariant",
    );
    if (!owner.conversationId || owner.ownerKey !== owner.conversationId) {
      throw new Error("assistant-workspace-publication-owner-invariant");
    }
  } else if (owner.source === "pi-skill-runs") {
    assertExactObjectKeys(
      owner,
      ["source", "ownerKey", "requestId"],
      "assistant-workspace-publication-owner-invariant",
    );
    if (!owner.requestId || owner.ownerKey !== owner.requestId) {
      throw new Error("assistant-workspace-publication-owner-invariant");
    }
  } else {
    assertExactObjectKeys(
      owner,
      ["source", "ownerKey", "requestId", "runKey"],
      "assistant-workspace-publication-owner-invariant",
    );
    if (
      !owner.runKey ||
      (owner.requestId !== null && !owner.requestId) ||
      owner.ownerKey !== (owner.requestId || owner.runKey)
    ) {
      throw new Error("assistant-workspace-publication-owner-invariant");
    }
  }
  if (
    !publication.publicationKind ||
    !Object.prototype.hasOwnProperty.call(
      ASSISTANT_WORKSPACE_REGION_REGISTRY,
      publication.publicationKind,
    )
  ) {
    throw new Error("assistant-workspace-publication-kind");
  }
  if (
    !(
      ASSISTANT_WORKSPACE_REGION_REGISTRY[publication.publicationKind]
        .sources as readonly AssistantWorkspacePublicationSource[]
    ).includes(owner.source)
  ) {
    throw new Error("assistant-workspace-publication-kind-not-applicable");
  }
  if (
    !publication.publicationForm ||
    !["region", "snapshot", "delta"].includes(publication.publicationForm)
  ) {
    throw new Error("assistant-workspace-publication-form");
  }
  if (
    publication.publicationKind !== "transcript" &&
    publication.publicationForm !== "region"
  ) {
    throw new Error("assistant-workspace-publication-form-kind");
  }
  if (
    !publication.publicationCause ||
    ![
      "initialization",
      "activation",
      "owner-switch",
      "page-request",
      "steady-state",
      "rebase",
      "diagnostic",
    ].includes(publication.publicationCause)
  ) {
    throw new Error("assistant-workspace-publication-cause");
  }
  if (
    !Number.isInteger(publication.regionRevision) ||
    Number(publication.regionRevision) <= 0 ||
    !Number.isInteger(publication.deliverySequence) ||
    Number(publication.deliverySequence) <= 0
  ) {
    throw new Error("assistant-workspace-publication-revision");
  }
  const validUnownedTranscript =
    publication.publicationKind === "transcript" &&
    publication.publicationForm === "snapshot" &&
    publication.payload &&
    "status" in publication.payload &&
    publication.payload.status === "idle";
  const validUnownedNavigation =
    publication.publicationKind === "owner-navigation" &&
    publication.publicationForm === "region";
  const validUnownedService =
    publication.publicationKind === "service-status" &&
    publication.publicationForm === "region";
  if (
    unowned &&
    !validUnownedTranscript &&
    !validUnownedNavigation &&
    !validUnownedService
  ) {
    throw new Error("assistant-workspace-publication-unowned-scope");
  }
  assertPublicationPayloadInvariant(
    publication.publicationKind,
    publication.publicationForm,
    publication.payload,
  );
}

function assertPublicationPayloadInvariant(
  kind: AssistantWorkspacePublicationKind,
  form: AssistantWorkspacePublicationForm,
  payload: AssistantWorkspacePublicationPayload | undefined,
) {
  if (kind === "transcript") {
    if (form === "snapshot") {
      assertExactObjectKeys(
        payload,
        ASSISTANT_WORKSPACE_TRANSCRIPT_SNAPSHOT_KEYS,
        "assistant-workspace-transcript-region",
      );
      assertTranscriptRegionInvariant(payload);
      return;
    }
    if (form === "delta") {
      assertExactObjectKeys(
        payload,
        ASSISTANT_WORKSPACE_TRANSCRIPT_DELTA_KEYS,
        "assistant-workspace-transcript-delta",
      );
      if (
        !Array.isArray((payload as AssistantWorkspaceTranscriptDelta).mutations)
      ) {
        throw new Error("assistant-workspace-transcript-delta-mutations");
      }
      return;
    }
    throw new Error("assistant-workspace-transcript-form");
  }
  assertExactObjectKeys(
    payload,
    assistantWorkspacePublicationPayloadKeys(kind, payload),
    `assistant-workspace-${kind}-payload`,
    ASSISTANT_WORKSPACE_OPTIONAL_PUBLICATION_PAYLOAD_KEYS[kind],
  );
  if (kind === "owner-control") {
    const baseline = payload as AssistantWorkspaceOwnerControl;
    if (
      baseline.replySubmission !== null &&
      !isAssistantReplySubmission(baseline.replySubmission)
    ) {
      throw new Error("assistant-workspace-owner-control-reply-submission");
    }
    assertExactObjectKeys(
      baseline.hint,
      ["kind", "message"],
      "assistant-workspace-owner-control-hint",
    );
    if (
      baseline.interaction !== null &&
      !parseAssistantPendingInteraction(baseline.interaction)
    ) {
      throw new Error("assistant-workspace-owner-control-interaction");
    }
    if (
      ![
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
      ].includes(baseline.hint.kind)
    ) {
      throw new Error("assistant-workspace-owner-control-hint-kind");
    }
    assertExactObjectKeys(
      baseline.connection,
      [
        "status",
        "sessionAvailable",
        "connected",
        "canConnect",
        "canDisconnect",
      ],
      "assistant-workspace-owner-control-connection",
    );
    assertExactObjectKeys(
      baseline.execution,
      ["canCancel", "canInterrupt"],
      "assistant-workspace-owner-control-execution",
    );
    assertExactObjectKeys(
      baseline.authentication,
      [
        "required",
        "canAuthenticate",
        "methodId",
        ...(Array.isArray(baseline.authentication?.methods) ? ["methods"] : []),
      ],
      "assistant-workspace-owner-control-authentication",
    );
    assertExactObjectKeys(
      baseline.permissionPolicy,
      ["autoApprove", "canSetAutoApprove"],
      "assistant-workspace-owner-control-permission-policy",
    );
    if (baseline.badges !== null) {
      assertExactObjectKeys(
        baseline.badges,
        ["control", "autoReply"],
        "assistant-workspace-owner-control-badges",
      );
      if (baseline.badges.control !== null) {
        assertExactObjectKeys(
          baseline.badges.control,
          ["state", "tone", "title"],
          "assistant-workspace-owner-control-badge-control",
        );
      }
      if (baseline.badges.autoReply !== null) {
        assertExactObjectKeys(
          baseline.badges.autoReply,
          ["active", "remainingSeconds", "progressPercent"],
          "assistant-workspace-owner-control-badge-auto-reply",
        );
      }
    }
  }
  if (kind === "owner-navigation") {
    const navigation = payload as AssistantWorkspaceOwnerNavigation;
    for (const group of navigation.groups) {
      assertExactObjectKeys(
        group,
        ["groupId", "label", "status", "disabledReason"],
        "assistant-workspace-owner-navigation-group",
      );
    }
    for (const entry of navigation.entries) {
      assertExactObjectKeys(
        entry,
        [
          "owner",
          "groupId",
          "label",
          "subtitle",
          "description",
          "groupLabel",
          "status",
          "backendStatus",
          "applyState",
          "attention",
          "updatedAt",
          "messageCount",
          "canArchive",
          "submission",
          "resumptionPending",
        ],
        "assistant-workspace-owner-navigation-entry",
      );
    }
  }
  if (kind === "service-status") {
    for (const item of (payload as AssistantWorkspaceServiceStatus).items) {
      assertExactObjectKeys(
        item,
        ["serviceId", "label", "status", "available", "message"],
        "assistant-workspace-service-status-item",
      );
      if (
        !["acp-connection", "host-bridge", "pi-runtime-capacity"].includes(
          item.serviceId,
        )
      ) {
        throw new Error("assistant-workspace-service-status-id");
      }
    }
  }
  if (kind === "plan") {
    for (const item of (payload as AssistantWorkspacePlan).items) {
      assertExactObjectKeys(
        item,
        ["itemId", "content", "priority", "status"],
        "assistant-workspace-plan-item",
      );
    }
  }
  if (kind === "permission") {
    const request = (payload as AssistantWorkspacePermission).request;
    if (request) {
      assertExactObjectKeys(
        request,
        ASSISTANT_WORKSPACE_PERMISSION_REQUEST_KEYS,
        "assistant-workspace-permission-request",
      );
      if (
        !["acp-tool", "zotero-write", "pi-tool"].includes(request.approvalKind)
      ) {
        throw new Error("assistant-workspace-permission-kind");
      }
      assertExactObjectKeys(
        request.tool,
        ["title", "callId"],
        "assistant-workspace-permission-tool",
      );
      assertExactObjectKeys(
        request.review,
        ["requestedAt", "command", "preview"],
        "assistant-workspace-permission-review",
      );
      for (const option of request.options) {
        assertExactObjectKeys(
          option,
          ["optionId", "label", "description"],
          "assistant-workspace-permission-option",
        );
      }
    }
  }
  if (kind === "composer") {
    const composer = payload as AssistantWorkspaceComposer;
    assertExactObjectKeys(
      composer.reply,
      ["status"],
      "assistant-workspace-composer-reply",
    );
    if (
      !["enabled", "disabled", "busy", "cancelling", "submitting"].includes(
        composer.reply.status,
      )
    ) {
      throw new Error("assistant-workspace-composer-reply-status");
    }
    const admissionRevision = composer.sendAdmissionRevision;
    if (
      admissionRevision !== undefined &&
      admissionRevision !== null &&
      (typeof admissionRevision !== "number" ||
        !Number.isInteger(admissionRevision) ||
        admissionRevision < 0)
    ) {
      throw new Error("assistant-workspace-composer-admission-revision");
    }
    const interactionBatch = composer.interactionBatch;
    if (
      interactionBatch !== undefined &&
      interactionBatch !== null &&
      !parseUserInteractionBatchV1(interactionBatch)
    ) {
      throw new Error("assistant-workspace-composer-interaction-batch");
    }
    if (composer.runtimeOptions !== null) {
      assertExactObjectKeys(
        composer.runtimeOptions,
        ["mode", "model", "reasoningEffort"],
        "assistant-workspace-composer-options",
      );
      for (const group of [
        composer.runtimeOptions.mode,
        composer.runtimeOptions.model,
        composer.runtimeOptions.reasoningEffort,
      ]) {
        assertExactObjectKeys(
          group,
          ["selectedOptionId", "options", "enabled"],
          "assistant-workspace-option-group",
        );
        for (const option of group.options) {
          assertExactObjectKeys(
            option,
            group === composer.runtimeOptions.model
              ? [
                  "optionId",
                  "label",
                  "description",
                  "providerId",
                  "providerLabel",
                  "modelIdentifier",
                  "favorite",
                ]
              : ["optionId", "label", "description"],
            "assistant-workspace-option",
          );
          if (group === composer.runtimeOptions.model) {
            const model =
              option as AssistantWorkspaceModelOptionGroup["options"][number];
            if (
              typeof model.favorite !== "boolean" ||
              typeof model.modelIdentifier !== "string" ||
              (model.providerId !== null &&
                typeof model.providerId !== "string") ||
              (model.providerLabel !== null &&
                typeof model.providerLabel !== "string")
            ) {
              throw new Error("assistant-workspace-model-option-invalid");
            }
          }
        }
      }
    }
  }
  if (kind === "owner-presentation") {
    const presentation = payload as AssistantWorkspaceOwnerPresentation;
    if (presentation.notice) {
      assertExactObjectKeys(
        presentation.notice,
        ["tone", "text"],
        "assistant-workspace-owner-presentation-notice",
      );
      if (
        !["info", "warning", "danger"].includes(presentation.notice.tone) ||
        !String(presentation.notice.text || "").trim()
      ) {
        throw new Error("assistant-workspace-owner-presentation-notice");
      }
    }
    if (presentation.usage) {
      assertExactObjectKeys(
        presentation.usage,
        ["used", "limit", "costText"],
        "assistant-workspace-owner-presentation-usage",
      );
    }
    for (const item of presentation.metadata) {
      assertExactObjectKeys(
        item,
        ["fieldId", "value"],
        "assistant-workspace-owner-presentation-item",
      );
      assertAssistantWorkspacePresentationField(item.fieldId);
    }
  }
  if (kind === "owner-details") {
    const details = payload as AssistantWorkspaceOwnerDetails;
    if (!["ready", "failed"].includes(details.status)) {
      throw new Error("assistant-workspace-owner-details-status");
    }
    if (details.error) {
      assertExactObjectKeys(
        details.error,
        ["code", "message"],
        "assistant-workspace-owner-details-error",
      );
    }
    for (const section of details.sections) {
      assertExactObjectKeys(
        section,
        ["sectionId", "collapsed", "items"],
        "assistant-workspace-owner-details-section",
      );
      if (
        !(section.sectionId in ASSISTANT_WORKSPACE_DETAILS_SECTION_REGISTRY)
      ) {
        throw new Error("assistant-workspace-owner-details-section");
      }
      for (const item of section.items) {
        assertExactObjectKeys(
          item,
          ["fieldId", "value", "format"],
          "assistant-workspace-owner-details-item",
        );
        if (!(item.fieldId in ASSISTANT_WORKSPACE_DETAILS_FIELD_REGISTRY)) {
          throw new Error("assistant-workspace-owner-details-field");
        }
        if (!["text", "path", "code", "json"].includes(item.format)) {
          throw new Error("assistant-workspace-owner-details-format");
        }
      }
    }
    for (const action of details.actions) {
      if (
        !(ASSISTANT_WORKSPACE_DETAILS_ACTIONS as readonly string[]).includes(
          action,
        )
      ) {
        throw new Error("assistant-workspace-owner-details-action");
      }
    }
  }
}

function assertAssistantWorkspacePresentationField(value: unknown) {
  if (
    !String(value || "").trim() ||
    !(String(value) in ASSISTANT_WORKSPACE_PRESENTATION_FIELD_REGISTRY)
  ) {
    throw new Error("assistant-workspace-owner-presentation-field");
  }
}

function assertExactObjectKeys(
  value: unknown,
  expectedKeys: readonly string[],
  errorCode: string,
  optionalKeys: readonly string[] = [],
) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorCode);
  }
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  const allowed = [...expectedKeys, ...optionalKeys];
  const allExpectedPresent = expected.every((key) => actual.includes(key));
  const allActualAllowed = actual.every((key) => allowed.includes(key));
  if (
    actual.length !== new Set(actual).size ||
    !allExpectedPresent ||
    !allActualAllowed
  ) {
    throw new Error(errorCode);
  }
}

export function assertAssistantWorkspacePublicationAck(
  value: unknown,
): asserts value is AssistantWorkspacePublicationAck {
  assertWireValue(value, "ack");
  const ack = value as Partial<AssistantWorkspacePublicationAck>;
  assertExactObjectKeys(
    ack,
    ["publicationId", "stage", "outcome", "reason", "failure"],
    "assistant-workspace-publication-ack-envelope",
  );
  if (!String(ack.publicationId || "").trim()) {
    throw new Error("assistant-workspace-publication-ack-id");
  }
  if (
    !ack.stage ||
    ![
      "shell-receive",
      "shell-forward",
      "child-apply",
      "render-complete",
    ].includes(ack.stage)
  ) {
    throw new Error("assistant-workspace-publication-ack-stage");
  }
  if (ack.outcome !== "accepted" && ack.outcome !== "rejected") {
    throw new Error("assistant-workspace-publication-ack-outcome");
  }
  if (
    ack.reason !== null &&
    ![
      "old-owner",
      "stale",
      "gap",
      "superseded",
      "invalid",
      "render-failed",
    ].includes(String(ack.reason))
  ) {
    throw new Error("assistant-workspace-publication-ack-reason");
  }
  if (ack.failure !== null) {
    assertExactObjectKeys(
      ack.failure,
      ["stage", "code"],
      "assistant-workspace-publication-ack-failure",
    );
    if (
      ![
        "projection",
        "toolbar",
        "banner",
        "message-counts",
        "transcript",
        "plan",
        "permission",
        "composer",
        "context-drawer",
        "details-drawer",
      ].includes(String(ack.failure?.stage)) ||
      ![
        "module-missing",
        "bridge-missing",
        "projection-failed",
        "render-failed",
        "effect-invalid",
        "container-missing",
        "node-map-missing",
        "page-items-missing",
        "page-invalid",
        "virtual-reconcile-failed",
        "row-reconcile-failed",
        "dom-commit-failed",
      ].includes(String(ack.failure?.code))
    ) {
      throw new Error("assistant-workspace-publication-ack-failure");
    }
  }
}

function assertWireValue(value: unknown, path: string): void {
  if (value === undefined) throw new Error(`undefined-wire-value:${path}`);
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      assertWireValue(entry, `${path}[${index}]`),
    );
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (ASSISTANT_WORKSPACE_FORBIDDEN_WIRE_FIELDS.has(key)) {
      throw new Error(`forbidden-wire-field:${key}`);
    }
    assertWireValue(entry, `${path}.${key}`);
  }
}

function assertTranscriptRegionInvariant(
  payload: AssistantWorkspacePublicationPayload | undefined,
) {
  if (!payload || !("status" in payload) || !("transcriptRevision" in payload))
    return;
  const region = payload as AssistantWorkspaceTranscriptRegion;
  const valid =
    (region.status === "idle" &&
      region.owner === null &&
      region.page === null &&
      region.error === null) ||
    (region.status === "loading" &&
      region.owner !== null &&
      region.page === null &&
      region.error === null) ||
    (region.status === "ready" &&
      region.owner !== null &&
      region.page !== null &&
      region.error === null) ||
    (region.status === "failed" &&
      region.owner !== null &&
      region.page === null &&
      region.error !== null);
  if (!valid)
    throw new Error("assistant-workspace-transcript-region-invariant");
}
