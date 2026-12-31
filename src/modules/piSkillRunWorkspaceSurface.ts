import { getPiSkillRunCoordinator, type PiSkillRunChange } from "./piSkillRun";
import {
  createFailedTranscriptRegion,
  createReadyTranscriptRegion,
  projectAssistantWorkspaceModelOptionGroup,
  type AssistantWorkspaceDetailsAction,
  type AssistantWorkspaceDetailsFieldId,
  type AssistantWorkspaceOwnerDetails,
  type AssistantWorkspaceOwner,
  type AssistantWorkspaceOwnerNavigation,
  type AssistantWorkspacePublicationKind,
} from "./assistant/publication/assistantWorkspacePublication";
import { createAssistantWorkspaceTranscriptPage } from "./assistant/publication/assistantWorkspaceTranscriptPublication";
import {
  createWorkspaceOwnerControl,
  defineAssistantWorkspaceSurfaceAdapter,
  mapWorkspaceChangeKindsToPublicationKinds,
  readWorkspaceOwnerRegions,
  skillRunSecondaryLabel,
} from "./assistant/workspace/assistantWorkspaceSurfaceSkeleton";
import { createAssistantMessageCounts } from "./assistant/publication/assistantMessageCounts";
import { mapPiWorkspaceTranscript } from "./piWorkspaceTranscript";
import { listPiModelConfigurationChoices } from "./piProviderConfiguration";
import {
  summarizePiUsageForDisplay,
  formatPiUsageDetails,
} from "../shared/piUsageContract";
import type { PiFailureEvidence } from "../shared/piFailureContract";
import { presentPiFailure } from "./piFailurePresentation";
import { getStringOrFallback } from "../utils/locale";

function usageLabel(
  summary: ReturnType<typeof summarizePiUsageForDisplay>["main"],
) {
  if (!summary.hasInvocations) return null;
  if (summary.unknownInvocations === 0) return String(summary.knownSubtotal);
  return summary.knownSubtotal > 0 ? `${summary.knownSubtotal} + ?` : "?";
}

export const createPiSkillRunsWorkspaceOwner = (
  requestId: string,
): Extract<AssistantWorkspaceOwner, { source: "pi-skill-runs" }> => ({
  source: "pi-skill-runs",
  ownerKey: requestId,
  requestId,
});

const ALL_KINDS = [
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
] as const;

export const PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING = {
  navigation: ["owner-navigation"],
  control: ["owner-control", "composer"],
  resources: ["composer"],
  presentation: ["owner-presentation"],
  details: ["owner-details"],
  counts: ["message-counts"],
  permission: ["permission", "composer", "owner-control"],
  transcript: ["transcript"],
} as const satisfies Record<
  PiSkillRunChange["kinds"][number],
  readonly AssistantWorkspacePublicationKind[]
>;

const TERMINAL_STATUSES = ["succeeded", "failed", "canceled"];

function displayText(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}

function safePiReceiptCode(value: unknown): string | null {
  const code = displayText(value);
  return code && /^[a-z][a-z0-9_]{1,95}$/.test(code) ? code : null;
}

function projectPiSkillRunDisplay(source: {
  status: string;
  applyState?: string;
  applyReceipt?: { status: string; code?: string };
  failure?: string;
  failureEvidence?: PiFailureEvidence;
  failureId?: string;
  httpFailure?: string;
  outcome?: { status: string; error?: string };
}) {
  const { status: providerStatus, applyReceipt: receipt, outcome } = source;
  const providerFailed = [
    "failed",
    "recovery_required",
    "state_unknown",
  ].includes(providerStatus);
  const failureCode =
    displayText(source.failure) || displayText(outcome?.error);
  const failure =
    providerFailed &&
    (failureCode || source.httpFailure || source.failureEvidence)
      ? presentPiFailure(
          failureCode || "",
          source.failureEvidence,
          source.httpFailure,
        )
      : undefined;
  const applyState =
    providerStatus === "succeeded"
      ? (source.applyState ?? receipt?.status ?? "pending")
      : null;
  const failureId = displayText(source.failureId)?.slice(0, 256) ?? null;
  const writebackFailed = applyState === "failed";
  const writebackPending = applyState === "pending" || applyState === "claimed";
  const writebackFailure = writebackFailed
    ? presentPiFailure("writeback_failed")
    : undefined;
  const receiptCode = writebackFailed ? safePiReceiptCode(receipt?.code) : null;
  const writebackTechnicalDetails = writebackFailure
    ? [
        ...writebackFailure.technicalDetails,
        ...(receiptCode
          ? [
              getStringOrFallback(
                "assistant-panel-field-stop-reason" as never,
                "Stop reason",
              ) +
                " · " +
                receiptCode,
            ]
          : []),
      ]
    : [];
  return {
    providerStatus,
    failure,
    writebackFailure,
    writebackTechnicalDetails,
    receiptCode,
    failureId,
    status: writebackPending
      ? "applying"
      : writebackFailed
        ? "failed"
        : providerStatus,
    applyState: writebackPending ? "running" : applyState,
    writebackFailed,
    writebackPending,
    error: failure?.summary ?? writebackFailure?.summary ?? null,
  };
}

// Local user-action errors (for example a diagnostic export that could not be
// written) are surface state, not run outcome. They are held here so the
// coordinator and the run's own terminal state are never touched; the run's
// failure stays reported through the details view's run-error field.
const ACTION_NOTICES = new Map<string, string>();

export function setPiSkillRunActionNotice(
  requestId: string,
  code: string | null,
): void {
  const key = String(requestId || "").trim();
  if (!key) return;
  if (code) ACTION_NOTICES.set(key, code);
  else ACTION_NOTICES.delete(key);
}

export function readPiSkillRunActionNotice(requestId: string): string | null {
  return ACTION_NOTICES.get(String(requestId || "").trim()) || null;
}

export function resetPiSkillRunActionNoticesForTests(): void {
  ACTION_NOTICES.clear();
}

export function createPiSkillRunsWorkspaceSurfaceAdapter(
  coordinator = getPiSkillRunCoordinator(),
) {
  return defineAssistantWorkspaceSurfaceAdapter({
    source: "pi-skill-runs" as const,
    supportedKinds: ALL_KINDS,
    selectedOwner: () => {
      const requestId = coordinator.ensureSelection();
      return requestId ? createPiSkillRunsWorkspaceOwner(requestId) : null;
    },
    async readOwnerNavigation(): Promise<AssistantWorkspaceOwnerNavigation> {
      const selectedId = coordinator.ensureSelection();
      const owners = await coordinator.list();
      return {
        selectedOwner: selectedId
          ? createPiSkillRunsWorkspaceOwner(selectedId)
          : null,
        selectedGroupId: "pi-skill-runs",
        groups: [
          {
            groupId: "pi-skill-runs",
            label: "Zotero Agent",
            status: "ready",
            disabledReason: null,
          },
        ],
        entries: owners.map((owner) => {
          const display = projectPiSkillRunDisplay(owner);
          // Q196 attention: a pending question/permission always lights up; a
          // recovery only does while it still has an actionable step. A
          // suspended run is user-initiated, so it never lights up.
          const recoveryActions = (
            owner as { recoveryActions?: readonly unknown[] }
          ).recoveryActions;
          const attention =
            owner.status === "waiting_user" ||
            owner.status === "waiting_permission" ||
            (owner.status === "recovery_required" &&
              Array.isArray(recoveryActions) &&
              recoveryActions.length > 0);
          return {
            owner: createPiSkillRunsWorkspaceOwner(owner.requestId),
            groupId: "pi-skill-runs",
            label: String(owner.taskName || owner.requestId),
            subtitle: skillRunSecondaryLabel({
              requestId: owner.requestId,
              skillId: owner.skillId,
            }),
            description: display.error,
            groupLabel: "Zotero Agent",
            status: display.status,
            backendStatus: null,
            applyState: display.applyState,
            attention: attention ? "attention" : null,
            updatedAt: owner.updatedAt || null,
            messageCount: owner.messageCount,
            canArchive: owner.canArchive,
            submission: null,
            resumptionPending: false,
          };
        }),
        queuedEntries: [],
        canCreateOwner: false,
        notice: null,
      };
    },
    mapChange(change: PiSkillRunChange) {
      return {
        owner: change.requestId
          ? createPiSkillRunsWorkspaceOwner(change.requestId)
          : null,
        targetsActiveOwner:
          change.requestId === coordinator.selectedId ||
          change.kinds.includes("navigation"),
        publicationKinds: mapWorkspaceChangeKindsToPublicationKinds(
          PI_SKILL_RUN_CHANGE_PUBLICATION_MAPPING,
          change.kinds,
        ),
        transcript: mapPiWorkspaceTranscript(change),
      };
    },
    async readOwnerRegions({
      owner,
      kinds,
    }: {
      owner: Extract<AssistantWorkspaceOwner, { source: "pi-skill-runs" }>;
      kinds: readonly Exclude<
        AssistantWorkspacePublicationKind,
        "owner-navigation" | "service-status" | "transcript"
      >[];
    }) {
      const model = await coordinator.readModel(owner.requestId);
      const display = projectPiSkillRunDisplay(model);
      const usageDetails = formatPiUsageDetails(model.usage);
      const runtimeLabel = getStringOrFallback(
        "assistant-workspace-source-zotero-agent" as never,
        "Zotero Agent",
      );
      const terminal =
        TERMINAL_STATUSES.includes(display.providerStatus) ||
        (model.status === "recovery_required" && !!model.outcome);
      const busy = display.providerStatus === "running";
      const usageSummary = summarizePiUsageForDisplay(
        model.usage.purposeTotals,
      );
      const used =
        usageSummary.owner.hasInvocations &&
        usageSummary.owner.unknownInvocations === 0
          ? usageSummary.owner.knownSubtotal
          : null;
      const modelChoices = listPiModelConfigurationChoices();
      const selectedChoice = modelChoices.find(
        (item) => item.id === model.model?.configurationId,
      );
      const mainUsage = usageLabel(usageSummary.main);
      const compactionUsage = usageLabel(usageSummary.compaction);
      // Text continuation is the suspended-run affordance; a waiting run is
      // answered through the interaction batch instead.
      const replyable = model.status === "suspended";
      // The owner accepts a model/reasoning change only while it is not
      // executing: waiting or suspended. Execution mode stays immutable.
      const selectionEditable =
        !busy &&
        ["waiting_user", "waiting_permission", "suspended"].includes(
          model.status,
        );
      const optionGroup = (
        options: { id: string; name: string }[],
        currentId: string | undefined,
      ) => ({
        enabled: selectionEditable && options.length > 0,
        selectedOptionId: currentId || null,
        options: options.map((option) => ({
          optionId: option.id,
          label: option.name,
          description: null,
        })),
      });
      const pending = model.pending[0];
      const restartConsentActions: AssistantWorkspaceDetailsAction[] =
        !terminal && model.model?.authVariant === "chatgpt" && model.prepared
          ? [
              model.restartConsentEnabled
                ? "disable-pi-skill-run-restart"
                : "enable-pi-skill-run-restart",
            ]
          : [];
      return readWorkspaceOwnerRegions({
        kinds,
        readers: {
          "owner-control": () =>
            createWorkspaceOwnerControl({
              status: display.status,
              busy,
              hint: {
                kind: display.writebackFailed
                  ? "error"
                  : display.writebackPending
                    ? "notice"
                    : terminal
                      ? display.providerStatus === "succeeded"
                        ? "completed"
                        : display.providerStatus === "canceled"
                          ? "canceled"
                          : "error"
                      : display.providerStatus === "waiting_user" ||
                          display.providerStatus === "waiting_permission"
                        ? "waiting_user"
                        : busy
                          ? "running"
                          : display.failure
                            ? "error"
                            : "hidden",
                message:
                  display.error ||
                  (display.writebackPending
                    ? getStringOrFallback(
                        "assistant-panel-status-apply-running" as never,
                        "Applying",
                      )
                    : null),
              },
              // The versioned batch is the only interaction presenter: the
              // singular legacy DTO is never derived, so the Reply region and
              // the owner-control region cannot both show the same questions.
              interaction: null,
              connection: {
                status: "local",
                sessionAvailable: true,
                connected: false,
                canConnect: false,
                canDisconnect: false,
              },
              execution: { canCancel: !terminal, canInterrupt: busy },
              authentication: {
                required: false,
                canAuthenticate: false,
                methodId: null,
              },
              permissionPolicy: {
                autoApprove: model.autoApprovePiPermissions === true,
                canSetAutoApprove: !terminal,
              },
              badges: null,
            }),
          "message-counts": () => {
            const counts = createAssistantMessageCounts(owner.ownerKey);
            counts.active = busy;
            counts.executionKey = model.turnId;
            counts.cumulative = {
              assistant: model.counts?.assistant || 0,
              thought: model.counts?.thought || 0,
              tool: model.counts?.tool || 0,
            };
            counts.current = { ...counts.cumulative };
            counts.revision = model.revision;
            return { counts };
          },
          plan: () => ({ items: [] }),
          permission: () => ({
            request: pending
              ? {
                  requestId: pending.call.callId,
                  approvalKind: "pi-tool" as const,
                  title: pending.call.name,
                  summary: pending.call.name,
                  tool: {
                    title: pending.call.name,
                    callId: pending.call.callId,
                  },
                  review: {
                    requestedAt: null,
                    command: null,
                    preview:
                      pending.admissionFacts !== undefined
                        ? JSON.stringify(pending.admissionFacts)
                        : JSON.stringify(pending.call.arguments).slice(
                            0,
                            12000,
                          ),
                  },
                  options: [
                    { optionId: "approve", label: "Allow", description: null },
                    { optionId: "deny", label: "Deny", description: null },
                  ],
                }
              : null,
          }),
          composer: () => ({
            reply: {
              status: busy ? "busy" : replyable ? "enabled" : "disabled",
            },
            runtimeOptions: {
              mode: optionGroup([], undefined),
              model: projectAssistantWorkspaceModelOptionGroup(
                modelChoices.map((item) => ({
                  id: item.id,
                  label: item.label,
                  modelIdentifier: item.modelId,
                })),
                model.model?.configurationId,
                selectionEditable && modelChoices.length > 0,
                new Set(),
              ),
              reasoningEffort: optionGroup(
                (selectedChoice?.reasoning ?? []).map((id) => ({
                  id,
                  name: id,
                })),
                model.model?.reasoning,
              ),
            },
            interactionBatch: model.interactionBatch || null,
          }),
          "owner-presentation": () => ({
            title: model.taskName || owner.requestId,
            subtitle: skillRunSecondaryLabel({
              requestId: owner.requestId,
              skillId: model.skillId,
              workflowLabel: model.workflowLabel,
            }),
            description: null,
            // The run's own failure wins; a local action error is only shown
            // when the run has no failure of its own to report.
            notice: display.error
              ? { tone: "danger", text: display.error }
              : readPiSkillRunActionNotice(owner.requestId)
                ? {
                    tone: "warning",
                    text: readPiSkillRunActionNotice(owner.requestId)!,
                  }
                : null,
            metadata: [
              { fieldId: "runtime" as const, value: runtimeLabel },
              { fieldId: "workspace" as const, value: model.workspaceLabel },
            ].filter((entry) => entry.value),
            usage:
              used === null
                ? null
                : {
                    used,
                    limit: model.model?.policy?.contextWindow || 0,
                    // A run that could not price an invocation never shows a total
                    // that would read as free.
                    costText:
                      model.usage.costUnknown > 0
                        ? null
                        : model.usage.cost + model.usage.compactionCost > 0
                          ? `$${(
                              model.usage.cost + model.usage.compactionCost
                            ).toFixed(4)}`
                          : null,
                  },
          }),
          "owner-details": () => {
            const item = (
              fieldId: AssistantWorkspaceDetailsFieldId,
              value: unknown,
            ) => ({
              fieldId,
              value: String(value ?? "").trim(),
              format: "text" as const,
            });
            const sections: AssistantWorkspaceOwnerDetails["sections"] = [
              {
                sectionId: "run" as const,
                collapsed: false,
                items: [
                  item("title", model.taskName || owner.requestId),
                  item("updated", model.updatedAt),
                  item("status", model.status),
                  item("mode", model.mode),
                  item("skill", model.skillId),
                  item("runtime", runtimeLabel),
                  item("model", model.model?.modelId),
                  item(
                    "run-error",
                    display.failure?.summary ??
                      display.writebackFailure?.summary ??
                      (model.submissionContext ? display.error : undefined),
                  ),
                  item(
                    "last-error",
                    model.submissionContext?.readonlyConflicts
                      ? getStringOrFallback(
                          "assistant-panel-subagent-readonly-conflict" as never,
                          "Read-only subtasks requested write access",
                        ) +
                          " × " +
                          model.submissionContext.readonlyConflicts
                      : model.submissionContext?.lastFailedTool,
                  ),
                  item("agent", model.submissionContext?.explanation),
                ].filter((entry) => entry.value),
              },
              {
                sectionId: "usage" as const,
                collapsed: false,
                items: [
                  item("input-tokens", usageDetails.inputTokens),
                  item("output-tokens", usageDetails.outputTokens),
                  item("cost", usageDetails.cost),
                  ...(mainUsage === null
                    ? []
                    : [item("usage-main", mainUsage)]),
                  ...(compactionUsage === null
                    ? []
                    : [item("usage-compaction", compactionUsage)]),
                ],
              },
              {
                sectionId: "validation" as const,
                collapsed: true,
                items: [
                  item("apply-result", model.applyReceipt?.status),
                  item("applied-at", model.applyReceipt?.applyKey),
                  item(
                    "stop-reason",
                    safePiReceiptCode(model.applyReceipt?.code),
                  ),
                  item("terminal", model.terminalAck),
                  item("validation-status", model.outcome?.status),
                ].filter((entry) => entry.value),
              },
              ...(display.failure?.technicalDetails.length ||
              display.writebackTechnicalDetails.length
                ? [
                    {
                      sectionId: "diagnostics" as const,
                      collapsed: true,
                      items: [
                        {
                          fieldId: "diagnostics" as const,
                          value: [
                            ...(display.failure?.technicalDetails ?? []),
                            ...display.writebackTechnicalDetails,
                          ].join("\n"),
                          format: "code" as const,
                        },
                      ],
                    },
                  ]
                : []),
            ].filter((section) => section.items.length > 0);
            const actions: AssistantWorkspaceOwnerDetails["actions"] = [
              "copy-id",
              ...(display.error ? ["open-diagnostics" as const] : []),
              "export-diagnostics",
              ...restartConsentActions,
              ...(model.status === "recovery_required" && !terminal
                ? ["check-owner-recovery" as const]
                : []),
              ...(model.canContinueRecovery
                ? ["continue-owner-recovery" as const]
                : []),
            ];
            const details = {
              status: "ready" as const,
              title: model.taskName || owner.requestId,
              subtitle: owner.requestId,
              sections,
              actions,
              error: null,
              ...(display.failureId ? { failureId: display.failureId } : {}),
            };
            return details;
          },
        },
      });
    },
    async readTranscriptPage({
      owner,
      request,
    }: {
      owner: Extract<AssistantWorkspaceOwner, { source: "pi-skill-runs" }>;
      request?: { cursor?: number | null; limit?: number };
    }) {
      try {
        const page = await coordinator.readPage(owner.requestId, request);
        return createReadyTranscriptRegion(
          owner,
          createAssistantWorkspaceTranscriptPage({
            owner,
            anchor: request?.cursor == null ? "tail" : "cursor",
            cursor: page.cursor,
            limit: page.limit,
            totalVisibleItemCount: page.total,
            previousCursor: page.previousCursor,
            nextCursor: page.nextCursor,
            sourceEventSeq: page.sourceEventSeq,
            items: page.items,
          }),
          0,
        );
      } catch {
        return createFailedTranscriptRegion(owner, {
          code: "transcript-page-read-failed",
          message: "Transcript unavailable",
        });
      }
    },
  });
}

export const PI_SKILL_RUNS_WORKSPACE_ADAPTER =
  createPiSkillRunsWorkspaceSurfaceAdapter();
