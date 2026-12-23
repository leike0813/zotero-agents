import { getAssistantExecutionDisplayMode } from "../../assistant/publication/assistantExecutionDisplayPolicy";
import { getAcpWorkspaceElicitation } from "../acpWorkspaceElicitation";
import {
  ASSISTANT_INTERACTION_FILE_MAX_BYTES,
  ASSISTANT_INTERACTION_TOTAL_MAX_BYTES,
  ASSISTANT_PENDING_INTERACTION_FILE_LIMIT,
  projectAssistantPendingInteractionFromHints,
} from "../../../shared/assistantInteractionContract";
import { snapshotAcpMessageCounts } from "../transport/acpExecutionProgress";
import { getAcpModelFavorites } from "../acpModelFavorites";
import {
  getAcpSkillRunWorkspaceReadModel,
  getAcpSkillRunWorkspaceDetailsReadModel,
  listAcpSkillRunSummaries,
  readAcpSkillRunTranscriptRegion,
  type AcpSkillRunWorkspaceChange,
  type AcpSkillRunWorkspaceChangeKind,
  type AcpSkillRunTranscriptPageRequest,
} from "./acpSkillRunStore";
import type {
  AssistantWorkspaceDetailsFieldId,
  AssistantWorkspaceOwnerNavigation,
  AssistantWorkspacePublicationKind,
} from "../../assistant/publication/assistantWorkspacePublication";
import {
  createAcpSkillsWorkspaceOwner,
  projectAssistantWorkspaceOptionGroup,
  projectAssistantWorkspaceModelOptionGroup,
  projectAssistantWorkspacePermissionRequest,
} from "../../assistant/publication/assistantWorkspacePublication";
import { getAssistantReplySubmission } from "../../assistant/workspace/assistantWorkspaceReplySubmission";
import type {
  AssistantWorkspacePublicationAdapter,
  AssistantWorkspacePublicationRuntimePayloadByKind,
} from "../../assistant/publication/assistantWorkspacePublicationRuntime";
import {
  createWorkspaceOwnerControl,
  defineAssistantWorkspaceSurfaceAdapter,
  listQueuedWorkspaceNavigationEntries,
  mapWorkspaceChangeKindsToPublicationKinds,
  readWorkspaceOwnerRegions,
  skillRunSecondaryLabel,
  type AssistantWorkspaceNavigationGroupAccumulator,
  type AssistantWorkspaceOwnerRegionKind,
} from "../../assistant/workspace/assistantWorkspaceSurfaceSkeleton";
import type { QueuedWorkflowUnitSnapshot } from "../../../jobQueue/workflowSubmissionQueueContracts";
import { workflowSubmissionQueue } from "../../../jobQueue/workflowSubmissionQueue";
import { listBackendInstancesSync } from "../../../backends/registry";
import { resolveBackendDisplayName } from "../../../backends/displayName";
import {
  canCheckAcpSkillRunWorkspaceResult,
  canEditAcpSkillRunModelConfiguration,
} from "./acpSkillRunActions";
import {
  ensureAcpSkillRunWorkspaceSelection,
  getSelectedAcpSkillRunRequestId,
} from "./acpSkillRunWorkspaceSelection";
import {
  isEligibleForPostTerminalAcpSkillRunConversation,
  isPostTerminalAcpSkillRunConversationConnected,
} from "./acpSkillRunStatus";

export const ACP_SKILL_RUN_CHANGE_PUBLICATION_MAPPING = {
  run: [
    "owner-control",
    "owner-navigation",
    "permission",
    "composer",
    "owner-presentation",
  ],
  transcript: ["transcript"],
  elicitation: ["owner-control"],
  plan: ["plan"],
  progress: ["message-counts"],
  "runtime-options": ["composer"],
  selection: ["owner-navigation"],
  archive: ["owner-navigation"],
  global: ["owner-navigation"],
} as const satisfies Record<
  AcpSkillRunWorkspaceChangeKind,
  readonly AssistantWorkspacePublicationKind[]
>;

export function mapAcpSkillRunChangeToPublicationKinds(
  kinds: readonly AcpSkillRunWorkspaceChangeKind[],
) {
  return mapWorkspaceChangeKindsToPublicationKinds(
    ACP_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
    kinds,
  );
}

type AcpSkillRunWorkspaceRecord = NonNullable<
  ReturnType<typeof getAcpSkillRunWorkspaceReadModel>
>;

function isAcpSkillRunConnected(record: AcpSkillRunWorkspaceRecord) {
  if (isEligibleForPostTerminalAcpSkillRunConversation(record)) {
    return isPostTerminalAcpSkillRunConversationConnected(record.requestId);
  }
  return (
    record.conversationState === "active" ||
    record.conversationRecoveryState === "connected"
  );
}

function acpSkillRunInteractionState(
  record: AcpSkillRunWorkspaceRecord,
  connected: boolean,
) {
  const status = String(record.status || "").trim();
  const activeContinuation =
    record.replyState === "submitted" || record.replyState === "accepted";
  const interruptedTurn =
    record.promptInterruptState === "confirmed" ||
    record.promptInterruptState === "forced";
  const connectedIdleRun =
    connected &&
    !["succeeded", "failed", "canceled"].includes(status) &&
    !record.activePrompt &&
    !activeContinuation &&
    record.replyState === "idle" &&
    !record.pendingPermission &&
    interruptedTurn;
  const waitingForUser =
    !activeContinuation &&
    (status === "waiting_user" ||
      (Boolean(record.pendingInteraction) && !record.activePrompt) ||
      connectedIdleRun);
  return { activeContinuation, waitingForUser };
}

function acpSkillRunHint(
  record: AcpSkillRunWorkspaceRecord,
  connected: boolean,
  interactionState: ReturnType<typeof acpSkillRunInteractionState>,
) {
  const status = String(record.status || "").trim();
  if (status === "succeeded") {
    return { kind: "completed" as const, message: null };
  }
  if (status === "canceled") {
    return { kind: "canceled" as const, message: null };
  }
  if (status === "failed") {
    return {
      kind: "error" as const,
      message: String(record.error || "").trim() || null,
    };
  }
  const error = String(record.error || record.conversationError || "").trim();
  if (error) return { kind: "error" as const, message: error };
  if (interactionState.waitingForUser) {
    return {
      kind: "waiting_user" as const,
      message: null,
    };
  }
  const recoverableDisconnected =
    Boolean(record.sessionId) &&
    !connected &&
    record.conversationRecoveryState === "available";
  if (recoverableDisconnected) {
    return { kind: "disconnected" as const, message: null };
  }
  if (status === "repairing") {
    return { kind: "repairing" as const, message: null };
  }
  if (
    status === "queued" ||
    status === "running" ||
    record.activePrompt ||
    interactionState.activeContinuation
  ) {
    return { kind: "running" as const, message: null };
  }
  if (status === "failed_retriable") {
    return { kind: "error" as const, message: null };
  }
  return { kind: "hidden" as const, message: null };
}

function projectAcpSkillRunPendingInteraction(
  record: AcpSkillRunWorkspaceRecord,
) {
  const pending = record.pendingInteraction;
  if (!pending) return null;
  return projectAssistantPendingInteractionFromHints({
    pendingKind: pending.uiHints.kind,
    uiHints: pending.uiHints,
    fileReply: {
      supported: String(pending.uiHints.kind || "").trim() === "upload_files",
      maxFiles: ASSISTANT_PENDING_INTERACTION_FILE_LIMIT,
      maxFileBytes: ASSISTANT_INTERACTION_FILE_MAX_BYTES,
      maxTotalBytes: ASSISTANT_INTERACTION_TOTAL_MAX_BYTES,
    },
  });
}

export async function readAcpSkillRunWorkspaceRegions(args: {
  requestId: string;
  kinds: readonly AssistantWorkspaceOwnerRegionKind[];
}): Promise<Partial<AssistantWorkspacePublicationRuntimePayloadByKind>> {
  const record = getAcpSkillRunWorkspaceReadModel(args.requestId);
  if (!record) return {};
  const connected = isAcpSkillRunConnected(record);
  const interactionState = acpSkillRunInteractionState(record, connected);
  const canCheckWorkspaceResult =
    record.status === "failed_retriable" &&
    canCheckAcpSkillRunWorkspaceResult(record.requestId);
  return readWorkspaceOwnerRegions({
    kinds: args.kinds,
    readers: {
      "message-counts": () => ({
        counts: snapshotAcpMessageCounts(record.requestId) || null,
      }),
      composer: () => {
        const options = record.runtimeOptions;
        const modelConfigurationEditable =
          canEditAcpSkillRunModelConfiguration(record);
        const selectedModeId = record.acpModeId || "";
        const selectedModelId = record.acpModelId || record.acpRawModelId || "";
        const selectedReasoningEffort = record.acpReasoningEffort || "";
        const modelOptions = options?.displayModelOptions?.length
          ? options.displayModelOptions
          : options?.modelOptions;
        const replyAllowed =
          connected &&
          !canCheckWorkspaceResult &&
          (interactionState.waitingForUser ||
            record.status === "failed_retriable" ||
            isEligibleForPostTerminalAcpSkillRunConversation(record));
        return {
          reply: {
            status:
              record.promptInterruptState === "requested"
                ? "cancelling"
                : record.activePrompt
                  ? "busy"
                  : interactionState.activeContinuation
                    ? "submitting"
                    : replyAllowed && !record.pendingPermission
                      ? "enabled"
                      : "disabled",
          },
          runtimeOptions: {
            mode: projectAssistantWorkspaceOptionGroup(
              connected ? options?.modeOptions || [] : [],
              selectedModeId,
              connected && Boolean(options?.modeOptions.length),
            ),
            model: projectAssistantWorkspaceModelOptionGroup(
              connected ? modelOptions || [] : [],
              selectedModelId,
              connected &&
                modelConfigurationEditable &&
                Boolean(modelOptions?.length),
              getAcpModelFavorites(record.backendId),
            ),
            reasoningEffort: projectAssistantWorkspaceOptionGroup(
              connected ? options?.reasoningEffortOptions || [] : [],
              selectedReasoningEffort,
              connected &&
                modelConfigurationEditable &&
                Boolean(options?.reasoningEffortOptions.length),
            ),
          },
        };
      },
      permission: () => ({
        request: projectAssistantWorkspacePermissionRequest(
          record.pendingPermission,
        ),
      }),
      plan: () => ({
        items: record.planEntries.map((entry, index) => ({
          itemId: `plan:${index}`,
          content: String(entry.content || ""),
          priority: entry.priority ? String(entry.priority) : null,
          status: entry.status ? String(entry.status) : null,
        })),
      }),
      "owner-presentation": () => {
        const title =
          String(
            record.taskName ||
              record.workflowLabel ||
              record.skillId ||
              record.requestId,
          ).trim() || record.requestId;
        return {
          title,
          subtitle: skillRunSecondaryLabel(record),
          description: null,
          notice: null,
          metadata: [
            {
              fieldId: "backend" as const,
              value: String(record.backendLabel || record.backendId || ""),
            },
            {
              fieldId: "workspace" as const,
              value: String(record.workspaceDir || ""),
            },
          ].filter((entry) => entry.value),
          usage: record.usage
            ? {
                used: Math.max(0, Number(record.usage.used) || 0),
                limit: Math.max(0, Number(record.usage.size) || 0),
                costText: null,
              }
            : null,
        };
      },
      "owner-details": async () => {
        const details = await getAcpSkillRunWorkspaceDetailsReadModel(
          args.requestId,
        );
        if (!details) return undefined;
        const item = (
          fieldId: AssistantWorkspaceDetailsFieldId,
          value: unknown,
          format: "text" | "path" | "code" | "json" = "text",
        ) => ({ fieldId, value: String(value || "").trim(), format });
        const section = <
          T extends
            | "run-paths"
            | "runner"
            | "validation"
            | "runtime-dependencies"
            | "output-revisions"
            | "runtime-logs"
            | "result-json",
        >(
          sectionId: T,
          collapsed: boolean,
          items: ReturnType<typeof item>[],
        ) => ({
          sectionId,
          collapsed,
          items: items.filter((entry) => entry.value),
        });
        return {
          status: "ready",
          title: record.taskName || record.workflowLabel || record.requestId,
          subtitle: record.requestId,
          sections: [
            section("run-paths", false, [
              item("workspace", details.workspaceDir, "path"),
              item("runtime", details.runtimeDir, "path"),
              item("input-manifest", details.inputManifestPath, "path"),
              item("result-artifact", details.resultJsonPath, "path"),
            ]),
            section("runner", false, [
              item("backend", details.backend),
              item("agent-family", details.agentFamily),
              item("mode", details.acpModeId),
              item("model", details.acpModelId),
              item("reasoning", details.acpReasoningEffort),
              item("raw-model", details.acpRawModelId),
              item("skill", details.skillId),
              item("skill-roots", details.skillRoots.join("\n"), "path"),
              item("session", details.sessionId),
            ]),
            section("validation", false, [
              item("validation-status", details.validationStatus),
              item("repair-rounds", details.repairRounds),
              item("validation-errors", details.validationErrors.join("\n")),
              item("run-error", details.error),
              item("conversation-error", details.conversationError),
              item("conversation-state", details.conversationState),
              item("apply-result", details.applyResultState),
              item("applied-at", details.appliedAt),
            ]),
            section("runtime-dependencies", false, [
              item("dependency-status", details.runtimeDependencyStatus),
              item("dependencies", details.runtimeDependencies.join("\n")),
              item("dependency-error", details.runtimeDependencyError),
            ]),
            section("output-revisions", true, [
              item("revision-count", details.outputRevisions.length),
              item(
                "candidate-preview",
                JSON.stringify(details.outputRevisions, null, 2),
                "json",
              ),
            ]),
            section("runtime-logs", true, [
              item(
                "logs",
                JSON.stringify(details.runtimeLogs, null, 2),
                "json",
              ),
            ]),
            section("result-json", true, [
              item("result-json", details.resultJsonText, "json"),
            ]),
          ].filter((entry) => entry.items.length > 0),
          actions: ["copy-id", "copy-diagnostics", "open-workspace"],
          error: null,
        };
      },
      "owner-control": () => {
        const connectionChanging =
          record.connectionActionState === "connecting" ||
          record.connectionActionState === "disconnecting";
        return createWorkspaceOwnerControl({
          replySubmission: getAssistantReplySubmission(
            createAcpSkillsWorkspaceOwner(record.requestId),
          ),
          status: String(record.status || "idle"),
          busy:
            record.status === "running" ||
            record.status === "repairing" ||
            record.activePrompt ||
            record.replyState === "submitted" ||
            record.replyState === "accepted",
          hint: acpSkillRunHint(record, connected, interactionState),
          interaction: interactionState.waitingForUser
            ? projectAcpSkillRunPendingInteraction(record)
            : null,
          elicitation: getAcpWorkspaceElicitation({
            source: "acp-skills",
            ownerKey: record.requestId,
          }),
          connection: {
            status: String(
              record.connectionActionState ||
                record.conversationState ||
                record.conversationRecoveryState ||
                "idle",
            ),
            sessionAvailable: Boolean(record.sessionId),
            connected,
            canConnect:
              (isEligibleForPostTerminalAcpSkillRunConversation(record) ||
                (!["succeeded", "failed", "canceled"].includes(
                  String(record.status || ""),
                ) &&
                  Boolean(record.sessionId))) &&
              (!connected || canCheckWorkspaceResult) &&
              !connectionChanging &&
              record.conversationState !== "ended" &&
              record.conversationRecoveryState !== "unavailable" &&
              record.conversationRecoveryState !== "unsupported",
            canDisconnect: connected && !connectionChanging,
          },
          execution: {
            canCancel: !["succeeded", "failed", "canceled"].includes(
              record.status,
            ),
            canInterrupt: record.activePrompt,
          },
          authentication: {
            required: false,
            canAuthenticate: false,
            methodId: null,
          },
          permissionPolicy: {
            autoApprove: record.autoApproveAcpPermissions === true,
            canSetAutoApprove: !["succeeded", "failed", "canceled"].includes(
              record.status,
            ),
          },
          badges: null,
        });
      },
    },
  });
}

function prepareAcpSkillsOwnerNavigation(): AssistantWorkspaceOwnerNavigation {
  const selectedRequestId = ensureAcpSkillRunWorkspaceSelection();
  const summaries = listAcpSkillRunSummaries({ includeArchived: false });
  const selectedOwner = selectedRequestId
    ? createAcpSkillsWorkspaceOwner(selectedRequestId)
    : null;
  const groups: AssistantWorkspaceNavigationGroupAccumulator = new Map();
  const backendById = new Map(
    listBackendInstancesSync().map((backend) => [backend.id, backend]),
  );
  for (const summary of summaries) {
    const groupId = String(summary.backendId || "").trim() || "default";
    if (!groups.has(groupId)) {
      groups.set(groupId, {
        groupId,
        label: String(summary.backendLabel || groupId).trim() || groupId,
        status: String(summary.backendStatus || "idle"),
        disabledReason: null,
      });
    }
  }
  const queuedGroupLabel = (entry: QueuedWorkflowUnitSnapshot) => {
    const backend = backendById.get(entry.backendId);
    return (
      resolveBackendDisplayName(entry.backendId, backend?.displayName) ||
      entry.backendId
    );
  };
  const queuedEntries = listQueuedWorkspaceNavigationEntries({
    backendType: "acp",
    groups,
    groupIdOf: (entry) => entry.backendId,
    missingGroupLabel: (entry) => queuedGroupLabel(entry),
    entryGroupLabel: (entry) => queuedGroupLabel(entry),
  });
  const selectedSummary = summaries.find(
    (summary) => summary.requestId === selectedRequestId,
  );
  return {
    selectedOwner,
    selectedGroupId: String(selectedSummary?.backendId || "").trim() || null,
    groups: [...groups.values()],
    entries: summaries.map((summary) => {
      const terminal = ["succeeded", "failed", "canceled"].includes(
        String(summary.status || ""),
      );
      const submission =
        !terminal && summary.submissionId
          ? workflowSubmissionQueue.getSubmissionDisplayIdentity(
              summary.submissionId,
            )
          : null;
      const slot = summary.submissionUnitId
        ? workflowSubmissionQueue.getSlotSnapshot(summary.submissionUnitId)
        : null;
      return {
        owner: createAcpSkillsWorkspaceOwner(summary.requestId),
        groupId: String(summary.backendId || "").trim() || "default",
        label:
          String(
            summary.taskName ||
              summary.workflowLabel ||
              summary.skillId ||
              summary.requestId,
          ).trim() || summary.requestId,
        subtitle: skillRunSecondaryLabel(summary),
        description: String(summary.error || "").trim() || null,
        groupLabel:
          String(summary.backendLabel || summary.backendId || "").trim() ||
          null,
        status: String(summary.status || "queued"),
        backendStatus: String(summary.backendStatus || "").trim() || null,
        applyState: String(summary.applyResultState || "").trim() || null,
        attention:
          String(summary.error || "").trim() ||
          (summary.pendingPermission ? "permission-required" : null),
        updatedAt: String(summary.updatedAt || "").trim() || null,
        messageCount: Math.max(0, Number(summary.transcriptItemCount) || 0),
        canArchive:
          terminal &&
          !summary.activePrompt &&
          summary.replyState !== "submitted" &&
          summary.replyState !== "accepted" &&
          summary.connectionActionState !== "connecting" &&
          summary.connectionActionState !== "disconnecting" &&
          summary.conversationRecoveryState !== "connecting" &&
          summary.conversationRecoveryState !== "connected",
        submission,
        resumptionPending: slot?.state === "resumption-pending",
      };
    }),
    queuedEntries,
    canCreateOwner: false,
    notice: null,
  };
}

export const ACP_SKILLS_WORKSPACE_ADAPTER =
  defineAssistantWorkspaceSurfaceAdapter({
    source: "acp-skills",
    supportedKinds: [
      "owner-navigation",
      "service-status",
      "owner-control",
      "message-counts",
      "transcript",
      "plan",
      "permission",
      "composer",
      "owner-presentation",
      "owner-details",
    ],
    selectedOwner() {
      const requestId = ensureAcpSkillRunWorkspaceSelection();
      return requestId ? createAcpSkillsWorkspaceOwner(requestId) : null;
    },
    async readOwnerNavigation() {
      return prepareAcpSkillsOwnerNavigation();
    },
    mapChange(change: AcpSkillRunWorkspaceChange, _context: undefined) {
      const selectedRequestId = getSelectedAcpSkillRunRequestId();
      const publicationKinds = mapAcpSkillRunChangeToPublicationKinds(
        change.kinds || [],
      );
      const changedRequestIds = change.requestIds || [];
      const requestId =
        change.global !== true && changedRequestIds.length === 1
          ? changedRequestIds[0]
          : "";
      return {
        owner: requestId ? createAcpSkillsWorkspaceOwner(requestId) : null,
        targetsActiveOwner:
          !!requestId && !!selectedRequestId && requestId === selectedRequestId,
        publicationKinds,
        transcript: {
          events: change.transcriptEvents || [],
          sourceEventSeq: change.transcriptEventSeq || 0,
          visibility: getAssistantExecutionDisplayMode(),
        },
      };
    },
    async readOwnerRegions(args) {
      return readAcpSkillRunWorkspaceRegions({
        requestId: args.owner.requestId,
        kinds: args.kinds,
      });
    },
    async readTranscriptPage(args) {
      return readAcpSkillRunTranscriptRegion({
        requestId: args.owner.requestId,
        transcriptReadMode: "page-first",
        transcriptPage: args.request,
      });
    },
  } satisfies AssistantWorkspacePublicationAdapter<
    "acp-skills",
    AcpSkillRunWorkspaceChange,
    undefined,
    AcpSkillRunTranscriptPageRequest
  >);
