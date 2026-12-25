export function buildDashboardSnapshotLabels(
  localize: (key: string, fallback: string) => string,
  migrationFailed = false,
) {
  return {
    home: localize("task-dashboard-tab-home", "Dashboard Home"),
    tabHome: localize("task-dashboard-tab-home", "Dashboard Home"),
    tabWorkflowOptions: localize(
      "task-dashboard-tab-workflow-options",
      "Workflow Options",
    ),
    tabProducts: localize("task-dashboard-tab-products", "Products"),
    tabMigrations: localize("task-dashboard-tab-migrations", "Migrations"),
    literatureMigrationPageTitle: localize(
      "task-dashboard-literature-migration-page-title",
      "Literature data migration",
    ),
    literatureMigrationUnavailable: localize(
      "task-dashboard-literature-migration-unavailable",
      "Literature artifact migration is unavailable in this runtime.",
    ),
    literatureMigrationScan: localize(
      "task-dashboard-literature-migration-scan",
      "Scan documents",
    ),
    literatureMigrationApply: localize(
      "task-dashboard-literature-migration-apply",
      "Start migration",
    ),
    literatureMigrationStop: localize(
      "task-dashboard-literature-migration-stop",
      "Stop after current document",
    ),
    literatureMigrationContinue: localize(
      "task-dashboard-literature-migration-continue",
      "Rescan and continue",
    ),
    literatureMigrationDiagnosticTitle: localize(
      "task-dashboard-literature-migration-diagnostic-title",
      "Primary diagnostic",
    ),
    literatureMigrationDiagnosticCause: localize(
      "task-dashboard-literature-migration-diagnostic-cause",
      "Cause",
    ),
    literatureMigrationDiagnosticOperation: localize(
      "task-dashboard-literature-migration-diagnostic-operation",
      "Operation",
    ),
    literatureMigrationDiagnosticOperationId: localize(
      "task-dashboard-literature-migration-diagnostic-operation-id",
      "Operation ID",
    ),
    literatureMigrationDiagnosticAttemptId: localize(
      "task-dashboard-literature-migration-diagnostic-attempt-id",
      "Attempt ID",
    ),
    literatureMigrationDiagnosticPhase: localize(
      "task-dashboard-literature-migration-diagnostic-phase",
      "Phase",
    ),
    literatureMigrationDiagnosticEffectPhase: localize(
      "task-dashboard-literature-migration-diagnostic-effect-phase",
      "Effect phase",
    ),
    literatureMigrationDiagnosticRecovery: localize(
      "task-dashboard-literature-migration-diagnostic-recovery",
      "Recovery",
    ),
    literatureMigrationDiagnosticAffected: localize(
      "task-dashboard-literature-migration-diagnostic-affected",
      "Affected",
    ),
    literatureMigrationDiagnosticResidual: localize(
      "task-dashboard-literature-migration-diagnostic-residual",
      "Residual",
    ),
    literatureMigrationDiagnosticUnavailable: localize(
      "task-dashboard-literature-migration-diagnostic-unavailable",
      "Durable mutation evidence is unavailable for this run.",
    ),
    literatureMigrationDiagnosticRetry: localize(
      "task-dashboard-literature-migration-diagnostic-retry",
      "Check the cause, then rescan and continue.",
    ),
    literatureMigrationDiagnosticFreshScan: localize(
      "task-dashboard-literature-migration-diagnostic-fresh-scan",
      "Run a fresh scan before retrying.",
    ),
    literatureMigrationDiagnosticManualRepair: localize(
      "task-dashboard-literature-migration-diagnostic-manual-repair",
      "Manual repair is required before retrying.",
    ),
    literatureMigrationReview: localize(
      "task-dashboard-literature-migration-review",
      "Review required",
    ),
    literatureMigrationReady: localize(
      "task-dashboard-literature-migration-ready",
      "Ready",
    ),
    literatureMigrationBlocked: localize(
      "task-dashboard-literature-migration-blocked",
      "Blocked",
    ),
    literatureMigrationEmpty: localize(
      "task-dashboard-literature-migration-empty",
      "No migration preview is active.",
    ),
    literatureMigrationHistory: localize(
      "task-dashboard-literature-migration-history",
      "Migration history",
    ),
    literatureMigrationHistoryEmpty: localize(
      "task-dashboard-literature-migration-history-empty",
      "No migration receipts yet.",
    ),
    literatureMigrationCandidate: localize(
      "task-dashboard-literature-migration-candidate",
      "Document",
    ),
    literatureMigrationProgress: localize(
      "task-dashboard-literature-migration-progress",
      "Progress",
    ),
    literatureMigrationAttention: localize(
      "task-dashboard-literature-migration-attention",
      "Attention required",
    ),
    literatureMigrationPrevious: localize(
      "task-dashboard-literature-migration-previous",
      "Previous",
    ),
    literatureMigrationNext: localize(
      "task-dashboard-literature-migration-next",
      "Next",
    ),
    literatureMigrationFirstPage: localize(
      "task-dashboard-literature-migration-first-page",
      "First page",
    ),
    literatureMigrationLastPage: localize(
      "task-dashboard-literature-migration-last-page",
      "Last page",
    ),
    literatureMigrationPage: localize(
      "task-dashboard-literature-migration-page",
      "Page",
    ),
    literatureMigrationSelected: localize(
      "task-dashboard-literature-migration-selected",
      "Selected",
    ),
    literatureMigrationVerified: localize(
      "task-dashboard-literature-migration-verified",
      "Verified",
    ),
    literatureMigrationUnresolved: localize(
      "task-dashboard-literature-migration-unresolved",
      "Unresolved",
    ),
    literatureMigrationRecovered: localize(
      "task-dashboard-literature-migration-recovered",
      "Recovered",
    ),
    literatureMigrationDropped: localize(
      "task-dashboard-literature-migration-dropped",
      "Dropped",
    ),
    literatureMigrationVerifiedHint: localize(
      "task-dashboard-literature-migration-verified-hint",
      "References that were converted and passed contract validation.",
    ),
    literatureMigrationUnresolvedHint: localize(
      "task-dashboard-literature-migration-unresolved-hint",
      "Citation mentions that could not be linked to any reference.",
    ),
    literatureMigrationRecoveredHint: localize(
      "task-dashboard-literature-migration-recovered-hint",
      "References recovered only from citation snapshots.",
    ),
    literatureMigrationDroppedHint: localize(
      "task-dashboard-literature-migration-dropped-hint",
      "Entries discarded because the title is missing or the year is invalid.",
    ),
    literatureMigrationOptionAcceptDamagedInput: localize(
      "task-dashboard-literature-migration-option-accept-damaged-input",
      "Migrate readable content (ignore read failures)",
    ),
    literatureMigrationBatchLabel: localize(
      "task-dashboard-literature-migration-batch-label",
      "Shared choice",
    ),
    literatureMigrationBatchHint: localize(
      "task-dashboard-literature-migration-batch-hint",
      "Applies to all matching issues in this scan; individual choices are kept.",
    ),
    literatureMigrationWizardOverviewTitle: localize(
      "task-dashboard-literature-migration-wizard-overview-title",
      "Migration overview",
    ),
    literatureMigrationWizardOverview: localize(
      "task-dashboard-literature-migration-wizard-overview",
      "Review scan results and choose how to handle each issue.",
    ),
    literatureMigrationWizardSourceOverview: localize(
      "task-dashboard-literature-migration-wizard-source-overview",
      "Migration creates new reference and citation data from legacy data. Skipped documents remain unchanged.",
    ),
    literatureMigrationWizardStepOverview: localize(
      "task-dashboard-literature-migration-wizard-step-overview",
      "Overview",
    ),
    literatureMigrationWizardStepProblems: localize(
      "task-dashboard-literature-migration-wizard-step-problems",
      "Issues",
    ),
    literatureMigrationWizardStepFinalReview: localize(
      "task-dashboard-literature-migration-wizard-step-final-review",
      "Final review",
    ),
    literatureMigrationWizardStepResults: localize(
      "task-dashboard-literature-migration-wizard-step-results",
      "Results",
    ),
    literatureMigrationWizardFinalReviewTitle: localize(
      "task-dashboard-literature-migration-wizard-final-review-title",
      "Review migration",
    ),
    literatureMigrationWizardFinalReview: localize(
      "task-dashboard-literature-migration-wizard-final-review",
      "Confirm each selected document and its choices before writing.",
    ),
    literatureMigrationWizardSourceImpact: localize(
      "task-dashboard-literature-migration-wizard-source-impact",
      "Applying creates new reference and citation data. It may remove only legacy data verified as migrated.",
    ),
    literatureMigrationWizardResetPolicy: localize(
      "task-dashboard-literature-migration-wizard-reset-policy",
      "Clear shared choice",
    ),
    literatureMigrationWizardIndividualSelection: localize(
      "task-dashboard-literature-migration-wizard-individual-selection",
      "Selected individually",
    ),
    literatureMigrationWizardAutomaticSelection: localize(
      "task-dashboard-literature-migration-wizard-automatic-selection",
      "Selected automatically",
    ),
    literatureMigrationWizardLastDecision: localize(
      "task-dashboard-literature-migration-wizard-last-decision",
      "Decision calculation",
    ),
    literatureMigrationWizardDecisionApplied: localize(
      "task-dashboard-literature-migration-wizard-decision-applied",
      "Choice saved",
    ),
    literatureMigrationWizardDecisionFailed: localize(
      "task-dashboard-literature-migration-wizard-decision-failed",
      "The choice could not be saved. All choices remain unchanged.",
    ),
    literatureMigrationWizardBack: localize(
      "task-dashboard-literature-migration-wizard-back",
      "Previous",
    ),
    literatureMigrationWizardContinue: localize(
      "task-dashboard-literature-migration-wizard-continue",
      "Continue",
    ),
    literatureMigrationWizardPending: localize(
      "task-dashboard-literature-migration-wizard-pending",
      "pending",
    ),
    literatureMigrationWizardResolved: localize(
      "task-dashboard-literature-migration-wizard-resolved",
      "Choice set",
    ),
    literatureMigrationWizardIndividualOverrides: localize(
      "task-dashboard-literature-migration-wizard-individual-overrides",
      "Individual choices kept",
    ),
    literatureMigrationWizardBatchDecision: localize(
      "task-dashboard-literature-migration-wizard-batch-decision",
      "Shared choice",
    ),
    literatureMigrationWizardIndividualDecision: localize(
      "task-dashboard-literature-migration-wizard-individual-decision",
      "Individual choice",
    ),
    literatureMigrationGuidanceStartProblems: localize(
      "task-dashboard-literature-migration-guidance-start-problems",
      "Start handling issues",
    ),
    literatureMigrationGuidanceNextProblem: localize(
      "task-dashboard-literature-migration-guidance-next-problem",
      "Next issue category",
    ),
    literatureMigrationGuidanceReviewChanges: localize(
      "task-dashboard-literature-migration-guidance-review-changes",
      "Review migration",
    ),
    literatureMigrationGuidanceBackOverview: localize(
      "task-dashboard-literature-migration-guidance-back-overview",
      "Back to overview",
    ),
    literatureMigrationGuidanceBackProblem: localize(
      "task-dashboard-literature-migration-guidance-back-problem",
      "Back to documents",
    ),
    literatureMigrationGuidanceAffectedDocuments: localize(
      "task-dashboard-literature-migration-guidance-affected-documents",
      "Affected documents",
    ),
    literatureMigrationGuidanceAffectedReferences: localize(
      "task-dashboard-literature-migration-guidance-affected-references",
      "Affected references and citations",
    ),
    literatureMigrationGuidanceShowMore: localize(
      "task-dashboard-literature-migration-guidance-show-more",
      "Show more",
    ),
    literatureMigrationGuidanceShowLess: localize(
      "task-dashboard-literature-migration-guidance-show-less",
      "Show less",
    ),
    literatureMigrationGuidanceUseGroupPolicy: localize(
      "task-dashboard-literature-migration-guidance-use-group-policy",
      "Use shared choice",
    ),
    literatureMigrationGuidanceClearGroupPolicy: localize(
      "task-dashboard-literature-migration-guidance-clear-group-policy",
      "Clear shared choice",
    ),
    literatureMigrationGuidanceIssueItemsUnavailable: localize(
      "task-dashboard-literature-migration-guidance-issue-items-unavailable",
      "These details are unavailable. Scan again to review them.",
    ),
    literatureMigrationGuidanceLoading: localize(
      "task-dashboard-literature-migration-guidance-loading",
      "Loading…",
    ),
    literatureMigrationGuidanceEmptyResults: localize(
      "task-dashboard-literature-migration-guidance-empty-results",
      "No matching documents.",
    ),
    literatureMigrationGuidanceGroupScope: localize(
      "task-dashboard-literature-migration-guidance-group-scope",
      "Applies to all matching issues in this scan; individual choices are kept.",
    ),
    literatureMigrationGuidanceSelectedPolicy: localize(
      "task-dashboard-literature-migration-guidance-selected-policy",
      "Selected",
    ),
    literatureMigrationGuidanceHistoryToggle: localize(
      "task-dashboard-literature-migration-guidance-history-toggle",
      "Migration history",
    ),
    ...Object.fromEntries(
      [
        [
          "CitationOnly",
          "citation-only",
          "Citation mentions have no matching reference record.",
        ],
        [
          "DuplicateReference",
          "duplicate-reference",
          "Several legacy entries point to the same reference.",
        ],
        [
          "ConflictingEvidence",
          "conflicting-evidence",
          "Legacy sources disagree about the artifact contents.",
        ],
        [
          "DamagedInput",
          "damaged-input",
          "Some source data is damaged or cannot be read safely.",
        ],
        ["DataLoss", "data-loss", "A choice may discard source information."],
        [
          "ReadOnlyLibrary",
          "read-only-library",
          "The library does not allow migration writes.",
        ],
        [
          "UnresolvedLinkage",
          "unresolved-linkage",
          "Citation mentions could not be linked to a reference.",
        ],
        [
          "AmbiguousLinkage",
          "ambiguous-linkage",
          "More than one reference could match this citation.",
        ],
        [
          "CitationSnapshotRecovery",
          "citation-snapshot-recovery",
          "A reference can be recovered from citation snapshots.",
        ],
        [
          "NoReferences",
          "no-references",
          "The legacy artifact contains no reference entries.",
        ],
        [
          "InvalidCanonicalArtifact",
          "invalid-canonical-artifact",
          "Existing data did not pass validation.",
        ],
        [
          "CanonicalConflict",
          "canonical-conflict",
          "New and existing data conflict.",
        ],
        [
          "UnsupportedInput",
          "unsupported-input",
          "The source format is not supported for conversion.",
        ],
      ].map(([name, key, fallback]) => [
        `literatureMigrationWizardReason${name}`,
        localize(
          `task-dashboard-literature-migration-wizard-reason-${key}`,
          fallback,
        ),
      ]),
    ),
    ...Object.fromEntries(
      [
        [
          "MergeDuplicates",
          "merge-duplicates",
          "Combine duplicate references into one reference.",
        ],
        [
          "KeepUnresolved",
          "keep-unresolved",
          "Keep the citation mention without linking it to a reference.",
        ],
        [
          "DropUnresolved",
          "drop-unresolved",
          "Remove citation mentions that cannot be linked to a reference.",
        ],
        [
          "AcceptRecovery",
          "accept-recovery",
          "Use reference details recovered from citation snapshots.",
        ],
        [
          "ReplaceCanonical",
          "replace-canonical",
          "Replace existing reference and citation data with verified data from the old document.",
        ],
        [
          "PreserveSource",
          "preserve-source",
          "Keep source information that is not recognized.",
        ],
        [
          "AcceptDataLoss",
          "accept-data-loss",
          "Proceed while discarding the listed source information.",
        ],
        [
          "SkipCandidate",
          "skip-candidate",
          "Skip this document and leave its source data unchanged.",
        ],
      ].map(([name, key, fallback]) => [
        `literatureMigrationWizardOption${name}`,
        localize(
          `task-dashboard-literature-migration-wizard-option-${key}`,
          fallback,
        ),
      ]),
    ),
    literatureMigrationDiagnosticsLabel: localize(
      "task-dashboard-literature-migration-diagnostics-label",
      "Diagnostic details",
    ),
    literatureMigrationDuplicateOf: localize(
      "task-dashboard-literature-migration-duplicate-of",
      "Duplicates",
    ),
    literatureMigrationSearchPlaceholder: localize(
      "task-dashboard-literature-migration-search-placeholder",
      "Search documents",
    ),
    literatureMigrationAll: localize(
      "task-dashboard-literature-migration-all",
      "All",
    ),
    literatureMigrationClassificationFilter: localize(
      "task-dashboard-literature-migration-classification-filter",
      "Classification",
    ),
    literatureMigrationReasonFilter: localize(
      "task-dashboard-literature-migration-reason-filter",
      "Issue",
    ),
    literatureMigrationDispositionFilter: localize(
      "task-dashboard-literature-migration-disposition-filter",
      "Disposition",
    ),
    literatureMigrationDetails: localize(
      "task-dashboard-literature-migration-details",
      "Details",
    ),
    literatureMigrationClose: localize(
      "task-dashboard-literature-migration-close",
      "Close",
    ),
    literatureMigrationApprove: localize(
      "task-dashboard-literature-migration-approve",
      "Approve and include",
    ),
    literatureMigrationSkip: localize(
      "task-dashboard-literature-migration-skip",
      "Skip this set",
    ),
    literatureMigrationIssues: localize(
      "task-dashboard-literature-migration-issues",
      "Issues",
    ),
    literatureMigrationFiltered: localize(
      "task-dashboard-literature-migration-filtered",
      "Filtered",
    ),
    literatureMigrationPending: localize(
      "task-dashboard-literature-migration-pending",
      "Pending",
    ),
    literatureMigrationInclude: localize(
      "task-dashboard-literature-migration-include",
      "Included",
    ),
    literatureMigrationSkipped: localize(
      "task-dashboard-literature-migration-skipped",
      "Skipped",
    ),
    ...Object.fromEntries(
      [
        ["MergeDuplicates", "merge-duplicates", "Merge duplicate references"],
        [
          "KeepUnresolved",
          "keep-unresolved",
          "Keep citation mentions unlinked",
        ],
        [
          "DropUnresolved",
          "drop-unresolved",
          "Remove unlinked citation mentions",
        ],
        ["AcceptRecovery", "accept-recovery", "Accept recovered reference"],
        ["ReplaceCanonical", "replace-canonical", "Replace existing data"],
        [
          "PreserveSource",
          "preserve-source",
          "Preserve unrecognized source evidence",
        ],
        ["AcceptDataLoss", "accept-data-loss", "Accept the listed data loss"],
        ["SkipCandidate", "skip-candidate", "Skip this document"],
      ].map(([name, key, fallback]) => [
        `literatureMigrationOption${name}`,
        localize(`task-dashboard-literature-migration-option-${key}`, fallback),
      ]),
    ),
    ...Object.fromEntries(
      [
        ["CitationOnly", "citation-only", "Citation without References"],
        ["DuplicateReference", "duplicate-reference", "Duplicate reference"],
        ["ConflictingEvidence", "conflicting-evidence", "Conflicting evidence"],
        ["DamagedInput", "damaged-input", "Damaged input"],
        ["DataLoss", "data-loss", "Data loss risk"],
        ["ReadOnlyLibrary", "read-only-library", "Read-only library"],
        ["UnresolvedLinkage", "unresolved-linkage", "Unresolved linkage"],
        ["AmbiguousLinkage", "ambiguous-linkage", "Ambiguous linkage"],
        [
          "CitationSnapshotRecovery",
          "citation-snapshot-recovery",
          "Recovered citation snapshot",
        ],
        ["NoReferences", "no-references", "No references"],
        [
          "InvalidCanonicalArtifact",
          "invalid-canonical-artifact",
          "Existing data did not pass validation",
        ],
        [
          "CanonicalConflict",
          "canonical-conflict",
          "New and existing data conflict",
        ],
        ["UnsupportedInput", "unsupported-input", "Unsupported input"],
      ].map(([name, key, fallback]) => [
        `literatureMigrationReason${name}`,
        localize(`task-dashboard-literature-migration-reason-${key}`, fallback),
      ]),
    ),
    tabBackends: localize("task-dashboard-tab-backends", "Backends"),
    acpTraceReplayTabTitle: localize(
      "task-dashboard-acp-trace-replay-tab-title",
      "ACP Trace & Replay",
    ),
    acpReplayProfilerTracePlaceholder: localize(
      "task-dashboard-acp-replay-profiler-trace-placeholder",
      "Local complete .ndjson trace path",
    ),
    acpTraceRecorderStepTitle: localize(
      "task-dashboard-acp-trace-recorder-step-title",
      "1. ACP Trace Recorder",
    ),
    acpReplayProfilerStepTitle: localize(
      "task-dashboard-acp-replay-profiler-step-title",
      "2. ACP Replay Profiler",
    ),
    acpTraceSensitiveWarning: localize(
      "task-dashboard-acp-trace-sensitive-warning",
      "Trace files contain complete prompts, assistant text, tool arguments, and outputs. They remain local and may contain sensitive data.",
    ),
    acpTraceType: localize("task-dashboard-acp-trace-type", "Trace type"),
    acpTraceChatSource: localize(
      "task-dashboard-acp-trace-chat-source",
      "ACP Chat conversation",
    ),
    acpTraceWorkflowSource: localize(
      "task-dashboard-acp-trace-workflow-source",
      "ACP Workflow execution",
    ),
    acpTraceMaxBytes: localize(
      "task-dashboard-acp-trace-max-bytes",
      "Maximum bytes",
    ),
    acpTraceMaxEvents: localize(
      "task-dashboard-acp-trace-max-events",
      "Maximum events",
    ),
    acpTraceMaxEventBytes: localize(
      "task-dashboard-acp-trace-max-event-bytes",
      "Maximum bytes per event",
    ),
    acpTraceAdvancedLimits: localize(
      "task-dashboard-acp-trace-advanced-limits",
      "Advanced capture limits",
    ),
    acpTraceArm: localize("task-dashboard-acp-trace-arm", "Arm Recorder"),
    acpTraceFinish: localize(
      "task-dashboard-acp-trace-finish",
      "Finish Recording",
    ),
    acpTraceFinishAfterTurn: localize(
      "task-dashboard-acp-trace-finish-after-turn",
      "Finish after Current Turn",
    ),
    acpTraceWaitingExplicitConnection: localize(
      "task-dashboard-acp-trace-waiting-explicit-connection",
      "Waiting for an explicit connection",
    ),
    acpTraceConnecting: localize(
      "task-dashboard-acp-trace-connecting",
      "Connecting",
    ),
    acpTraceBound: localize(
      "task-dashboard-acp-trace-bound",
      "Recording bound target",
    ),
    acpTraceStopping: localize(
      "task-dashboard-acp-trace-stopping",
      "Waiting for active work to finish",
    ),
    acpTraceSessionReplaced: localize(
      "task-dashboard-acp-trace-session-replaced",
      "A replacement remote session is not being recorded.",
    ),
    acpTraceCancel: localize(
      "task-dashboard-acp-trace-cancel",
      "Cancel Recording",
    ),
    acpTraceSave: localize(
      "task-dashboard-acp-trace-save",
      "Save & Use for Replay",
    ),
    acpTraceOpenFolder: localize(
      "task-dashboard-acp-trace-open-folder",
      "Open Folder",
    ),
    acpTraceNewRecording: localize(
      "task-dashboard-acp-trace-new-recording",
      "New Recording",
    ),
    acpReplayCompleteTrace: localize(
      "task-dashboard-acp-replay-complete-trace",
      "Complete local trace",
    ),
    acpReplayBrowse: localize("task-dashboard-acp-replay-browse", "Browse…"),
    acpReplayPhase: localize("task-dashboard-acp-replay-phase", "Phase"),
    acpReplayPhasePlaceholder: localize(
      "task-dashboard-acp-replay-phase-placeholder",
      "e.g. governance round 2",
    ),
    acpReplayPhaseInvalid: localize(
      "task-dashboard-acp-replay-phase-invalid",
      "Enter a valid stage (1–80 characters).",
    ),
    acpReplaySample: localize("task-dashboard-acp-replay-sample", "Sample"),
    acpReplayProgress: localize(
      "task-dashboard-acp-replay-progress",
      "Progress",
    ),
    acpReplayEvidenceDetails: localize(
      "task-dashboard-acp-replay-evidence-details",
      "Trace and run evidence",
    ),
    acpReplayCadence: localize("task-dashboard-acp-replay-cadence", "Cadence"),
    acpReplayCadenceRecorded: localize(
      "task-dashboard-acp-replay-cadence-recorded",
      "Recorded time",
    ),
    acpReplayCadenceLogical: localize(
      "task-dashboard-acp-replay-cadence-logical",
      "Logical time",
    ),
    acpReplayCadenceBurst: localize(
      "task-dashboard-acp-replay-cadence-burst",
      "Burst",
    ),
    acpReplayRun: localize(
      "task-dashboard-acp-replay-run",
      "Run Nine-Replay Matrix",
    ),
    acpReplayCancel: localize(
      "task-dashboard-acp-replay-cancel",
      "Cancel Replay",
    ),
    acpReplayOpenResultFolder: localize(
      "task-dashboard-acp-replay-open-result-folder",
      "Open Result Folder",
    ),
    loadingDashboard: localize(
      "task-dashboard-loading",
      "Loading dashboard...",
    ),
    runningTitle: localize("task-dashboard-running-title", "Active Tasks"),
    summaryTotal: localize("task-dashboard-summary-total", "Total"),
    summaryRunning: localize("task-dashboard-summary-running", "Running"),
    summarySucceeded: localize("task-dashboard-summary-succeeded", "Succeeded"),
    summaryFailed: localize("task-dashboard-summary-failed", "Failed"),
    summaryCanceled: localize("task-dashboard-summary-canceled", "Canceled"),
    colTask: localize("task-dashboard-column-task", "Task"),
    colWorkflow: localize("task-dashboard-column-workflow", "Workflow"),
    colBackend: localize("task-dashboard-col-backend", "Backend"),
    colStatus: localize("task-dashboard-column-status", "Status"),
    colRequestId: localize("task-dashboard-col-request-id", "Request ID"),
    colJobId: localize("task-dashboard-col-job-id", "Job ID"),
    colEngine: localize("task-dashboard-col-engine", "Engine"),
    colTime: localize("task-dashboard-col-time", "Time"),
    colLevel: localize("task-dashboard-col-level", "Level"),
    colStage: localize("task-dashboard-col-stage", "Stage"),
    colScope: localize("task-dashboard-col-scope", "Scope"),
    colMessage: localize("task-dashboard-col-message", "Message"),
    colUpdatedAt: localize("task-dashboard-col-updated-at", "Updated At"),
    colActions: localize("task-dashboard-col-actions", "Actions"),
    noBackends: localize(
      "task-dashboard-sidebar-empty",
      "No backend profiles.",
    ),
    noRunning: localize("task-dashboard-running-empty", "No active tasks."),
    noHistory: localize(
      "task-dashboard-detail-empty",
      "Select one backend from sidebar.",
    ),
    backendNoTasks: localize(
      "task-dashboard-backend-empty",
      "No tasks for this backend.",
    ),
    openManagement: localize(
      "task-dashboard-open-management",
      "Open Backend UI",
    ),
    closeManagement: localize(
      "task-dashboard-close-management",
      "Back to Runs",
    ),
    openManagementExternal: localize(
      "task-dashboard-open-management-external",
      "Open in Browser",
    ),
    managementLoadFailed: localize(
      "task-dashboard-management-load-failed",
      "Management UI failed to load.",
    ),
    managementLoading: localize(
      "task-dashboard-management-loading",
      "Loading management UI...",
    ),
    refreshModelCache: localize(
      "backend-manager-refresh-model-cache",
      "Refresh Model Cache",
    ),
    openRun: localize("task-dashboard-open-run", "Open Run"),
    cancelRun: localize("task-dashboard-skillrunner-cancel", "Cancel Run"),
    cancelQueuedWorkflowUnit: localize(
      "workflow-queue-cancel",
      "Cancel queued workflow unit",
    ),
    logsTitle: localize("task-dashboard-generic-logs-title", "Runtime Logs"),
    logsEmpty: localize(
      "task-dashboard-generic-logs-empty",
      "No runtime logs captured.",
    ),
    logsBoundTask: localize(
      "task-dashboard-generic-logs-bound-task",
      "Bound Task",
    ),
    logsBoundRequestId: localize(
      "task-dashboard-generic-logs-bound-request-id",
      "Bound Request ID",
    ),
    logsBoundJobId: localize(
      "task-dashboard-generic-logs-bound-job-id",
      "Bound Job ID",
    ),
    logsDetailTitle: localize(
      "task-dashboard-generic-logs-detail-title",
      "Log Details",
    ),
    logsDetailClose: localize("task-dashboard-generic-logs-close", "Close"),
    logsException: localize(
      "task-dashboard-generic-logs-exception",
      "Exception",
    ),
    logsViewTask: localize(
      "task-dashboard-generic-logs-view-task",
      "Bind Logs",
    ),
    logsOpenDiagnostics: localize(
      "task-dashboard-generic-logs-open-diagnostics",
      "Diagnostic Export",
    ),
    workflowSettingsNoConfigurable: localize(
      "task-dashboard-workflow-settings-empty",
      "No configurable workflows.",
    ),
    workflowSettingsWorkflowLabel: localize(
      "workflow-settings-workflow-label",
      "Workflow",
    ),
    workflowSettingsProviderLabel: localize(
      "workflow-settings-provider-label",
      "Provider",
    ),
    workflowSettingsProfileLabel: localize(
      "workflow-settings-profile-label",
      "Profile",
    ),
    workflowSettingsDefaultOption: localize(
      "workflow-settings-default-option",
      "Default",
    ),
    workflowSettingsRefreshCatalog: localize(
      "workflow-settings-refresh-acp-runtime-cache",
      "Refresh ACP Config Cache",
    ),
    workflowSettingsCatalogLoading: localize(
      "workflow-settings-refresh-acp-runtime-cache-running",
      "Refreshing ACP Config Cache...",
    ),
    workflowSettingsWorkflowParamsTitle: localize(
      "workflow-settings-persisted-workflow-params-title",
      "Workflow Parameters",
    ),
    workflowSettingsProviderOptionsTitle: localize(
      "workflow-settings-persisted-provider-options-title",
      "Provider Runtime Options",
    ),
    workflowSettingsNoWorkflowParams: localize(
      "workflow-settings-no-workflow-params",
      "This workflow has no configurable parameters.",
    ),
    workflowSettingsNoProviderOptions: localize(
      "workflow-settings-no-provider-options",
      "This provider has no configurable runtime options.",
    ),
    workflowSettingsBlockedNoProfile: localize(
      "workflow-settings-submit-blocked-no-profile",
      "No backend profile available. Please configure one first.",
    ),
    workflowSettingsNumberInvalid: localize(
      "workflow-settings-number-invalid",
      "Please enter a valid number.",
    ),
    workflowSettingsPositiveIntegerRequired: localize(
      "workflow-settings-positive-integer-required",
      "Please enter a positive integer.",
    ),
    workflowSettingsParameterRequired: localize(
      "workflow-settings-parameter-required",
      "This field is required.",
    ),
    workflowSettingsSaving: localize(
      "workflow-settings-dashboard-saving",
      "Saving...",
    ),
    workflowSettingsSaved: localize(
      "workflow-settings-dashboard-saved",
      "Saved",
    ),
    workflowSettingsSaveError: localize(
      "workflow-settings-dashboard-save-error",
      "Save failed",
    ),
    runtimeLogsTabTitle: localize(
      "task-dashboard-runtime-logs-tab-title",
      "Runtime Logs",
    ),
    runtimeLogsLevelDebug: localize(
      "task-dashboard-runtime-logs-level-debug",
      "Debug",
    ),
    runtimeLogsLevelInfo: localize(
      "task-dashboard-runtime-logs-level-info",
      "Info",
    ),
    runtimeLogsLevelWarn: localize(
      "task-dashboard-runtime-logs-level-warn",
      "Warn",
    ),
    runtimeLogsLevelError: localize(
      "task-dashboard-runtime-logs-level-error",
      "Error",
    ),
    runtimeLogsClearConfirm: localize(
      "task-dashboard-runtime-logs-clear-confirm",
      "Are you sure you want to clear all runtime logs?",
    ),
    synthesisSidecarTabTitle: localize(
      "task-dashboard-synthesis-sidecar-tab-title",
      "Synthesis Sidecar",
    ),
    synthesisSidecarCorrelationPlaceholder: localize(
      "task-dashboard-synthesis-sidecar-correlation-placeholder",
      "correlation / request / operation / attempt",
    ),
    synthesisSidecarEmpty: localize(
      "task-dashboard-synthesis-sidecar-empty",
      "No sidecar traces in this debug session.",
    ),
    synthesisSidecarFilterLabel: localize(
      "task-dashboard-synthesis-sidecar-filter-label",
      "Trace / operation / capability",
    ),
    synthesisSidecarFilterPlaceholder: localize(
      "task-dashboard-synthesis-sidecar-filter-placeholder",
      "Filter traces",
    ),
    synthesisSidecarColOutcome: localize(
      "task-dashboard-synthesis-sidecar-col-outcome",
      "Outcome",
    ),
    synthesisSidecarColTrace: localize(
      "task-dashboard-synthesis-sidecar-col-trace",
      "Trace",
    ),
    synthesisSidecarColOperation: localize(
      "task-dashboard-synthesis-sidecar-col-operation",
      "Operation",
    ),
    synthesisSidecarColStarted: localize(
      "task-dashboard-synthesis-sidecar-col-started",
      "Started",
    ),
    synthesisSidecarColSpans: localize(
      "task-dashboard-synthesis-sidecar-col-spans",
      "Spans",
    ),
    synthesisSidecarColDropped: localize(
      "task-dashboard-synthesis-sidecar-col-dropped",
      "Dropped",
    ),
    synthesisSidecarDetailTitle: localize(
      "task-dashboard-synthesis-sidecar-detail-title",
      "Causal trace",
    ),
    synthesisSidecarDetailEmpty: localize(
      "task-dashboard-synthesis-sidecar-detail-empty",
      "No trace selected",
    ),
    synthesisSidecarCopy: localize(
      "task-dashboard-synthesis-sidecar-copy",
      "Copy trace",
    ),
    synthesisSidecarCopyToast: localize(
      "task-dashboard-synthesis-sidecar-copy-toast",
      "Trace copied",
    ),
    synthesisSidecarFilterOutcome: localize(
      "task-dashboard-synthesis-sidecar-filter-outcome",
      "Outcome",
    ),
    synthesisSidecarShowAll: localize(
      "task-dashboard-synthesis-sidecar-show-all",
      "Show all",
    ),
    synthesisSidecarFilterOperation: localize(
      "task-dashboard-synthesis-sidecar-filter-operation",
      "Operation",
    ),
    synthesisSidecarOutcomeStarted: localize(
      "task-dashboard-synthesis-sidecar-outcome-started",
      "Started",
    ),
    synthesisSidecarOutcomeFailed: localize(
      "task-dashboard-synthesis-sidecar-outcome-failed",
      "Failed",
    ),
    synthesisSidecarOutcomeSucceeded: localize(
      "task-dashboard-synthesis-sidecar-outcome-succeeded",
      "Succeeded",
    ),
    synthesisSidecarResultCount: localize(
      "task-dashboard-synthesis-sidecar-result-count",
      "Showing { $visible } of { $total }",
    ),
    synthesisSidecarStatusLabel: localize(
      "task-dashboard-synthesis-sidecar-status-label",
      "Sidecar status",
    ),
    synthesisSidecarStatusRecovery: localize(
      "task-dashboard-synthesis-sidecar-status-recovery",
      "Recovery",
    ),
    synthesisSidecarStatusReason: localize(
      "task-dashboard-synthesis-sidecar-status-reason",
      "Reason",
    ),
    synthesisSidecarSummaryTraces: localize(
      "task-dashboard-synthesis-sidecar-summary-traces",
      "Traces",
    ),
    synthesisSidecarSummaryEvents: localize(
      "task-dashboard-synthesis-sidecar-summary-events",
      "Events",
    ),
    synthesisSidecarSummaryActive: localize(
      "task-dashboard-synthesis-sidecar-summary-active",
      "Active",
    ),
    synthesisSidecarSummaryDropped: localize(
      "task-dashboard-synthesis-sidecar-summary-dropped",
      "Dropped",
    ),
    skillRunnerConnectionAuditTabTitle: localize(
      "task-dashboard-skillrunner-audit-tab-title",
      "SkillRunner Connection Audit",
    ),
    skillRunnerConnectionAuditTitle: localize(
      "task-dashboard-skillrunner-audit-title",
      "SkillRunner Connection Audit",
    ),
    skillRunnerConnectionAuditEmpty: localize(
      "task-dashboard-skillrunner-audit-empty",
      "No SkillRunner connection events.",
    ),
    skillRunnerConnectionAuditCopyJson: localize(
      "task-dashboard-skillrunner-audit-copy-json",
      "Copy JSON",
    ),
    skillRunnerConnectionAuditCopied: localize(
      "task-dashboard-skillrunner-audit-copied",
      "Connection audit JSON copied.",
    ),
    skillRunnerConnectionAuditMetricActive: localize(
      "task-dashboard-skillrunner-audit-metric-active",
      "Active connections",
    ),
    skillRunnerConnectionAuditMetricQueued: localize(
      "task-dashboard-skillrunner-audit-metric-queued",
      "Queued requests",
    ),
    skillRunnerConnectionAuditMetricStreams: localize(
      "task-dashboard-skillrunner-audit-metric-streams",
      "Streams",
    ),
    skillRunnerConnectionAuditMetricTimeouts: localize(
      "task-dashboard-skillrunner-audit-metric-timeouts",
      "Timeouts",
    ),
    skillRunnerConnectionAuditMetricLate: localize(
      "task-dashboard-skillrunner-audit-metric-late",
      "Late settlements",
    ),
    skillRunnerConnectionAuditByBackend: localize(
      "task-dashboard-skillrunner-audit-by-backend",
      "By backend",
    ),
    skillRunnerConnectionAuditByLane: localize(
      "task-dashboard-skillrunner-audit-by-lane",
      "By lane",
    ),
    skillRunnerConnectionAuditEvents: localize(
      "task-dashboard-skillrunner-audit-events",
      "Recent events",
    ),
    skillRunnerConnectionAuditColEvent: localize(
      "task-dashboard-skillrunner-audit-col-event",
      "Event",
    ),
    skillRunnerConnectionAuditColLane: localize(
      "task-dashboard-skillrunner-audit-col-lane",
      "Lane",
    ),
    skillRunnerConnectionAuditColOperation: localize(
      "task-dashboard-skillrunner-audit-col-operation",
      "Operation",
    ),
    skillRunnerConnectionAuditColDuration: localize(
      "task-dashboard-skillrunner-audit-col-duration",
      "Duration",
    ),
    skillRunnerConnectionAuditColReason: localize(
      "task-dashboard-skillrunner-audit-col-reason",
      "Reason",
    ),
    skillRunnerConnectionAuditMetricPhysicalDebt: localize(
      "task-dashboard-skillrunner-audit-metric-physical-debt",
      "Physical debt",
    ),
    skillRunnerConnectionAuditMetricDegradedBackends: localize(
      "task-dashboard-skillrunner-audit-metric-degraded-backends",
      "Degraded backends",
    ),
    skillRunnerConnectionAuditMetricSkippedLowPriority: localize(
      "task-dashboard-skillrunner-audit-metric-skipped-low-priority",
      "Skipped low-priority",
    ),
    skillRunnerConnectionAuditByPhysicalDebt: localize(
      "task-dashboard-skillrunner-audit-by-physical-debt",
      "Physical debt",
    ),
    runtimeLogsClear: localize(
      "task-dashboard-runtime-logs-clear",
      "Clear Logs",
    ),
    runtimeLogsCopySelected: localize(
      "task-dashboard-runtime-logs-copy-selected",
      "Copy Selected",
    ),
    runtimeLogsCopyDetail: localize(
      "task-dashboard-runtime-logs-copy-detail",
      "Copy Log",
    ),
    runtimeLogsCopyVisibleNDJSON: localize(
      "task-dashboard-runtime-logs-copy-visible-ndjson",
      "Copy Visible (NDJSON)",
    ),
    runtimeLogsCopyIssueSummary: localize(
      "task-dashboard-runtime-logs-copy-issue-summary",
      "Copy Issue Summary",
    ),
    runtimeLogsCopyDiagnosticBundle: localize(
      "task-dashboard-runtime-logs-copy-diagnostic-bundle",
      "Copy Diagnostic Bundle",
    ),
    runtimeLogsDiagnosticMode: localize(
      "task-dashboard-runtime-logs-diagnostic-mode",
      "Diagnostic Mode",
    ),
    runtimeLogsBudget: localize("log-viewer-budget", "Budget: { $value }"),
    runtimeLogsTimeRangeCurrent: localize(
      "task-dashboard-runtime-logs-current-session",
      "Current Session",
    ),
    runtimeLogsTimeRangeHistory: localize(
      "task-dashboard-runtime-logs-retained-history",
      "Retained History",
    ),
    runtimeLogsClearContext: localize(
      "task-dashboard-runtime-logs-clear-context",
      "Clear Context",
    ),
    runtimeLogsSelectToView: localize(
      "task-dashboard-runtime-logs-select-to-view",
      "Select a log entry to view details.",
    ),
    runtimeLogsFilterBackend: localize(
      "task-dashboard-runtime-logs-filter-backend",
      "Backend",
    ),
    runtimeLogsFilterWorkflow: localize(
      "task-dashboard-runtime-logs-filter-workflow",
      "Workflow",
    ),
    runtimeLogsFilterAll: localize(
      "task-dashboard-runtime-logs-filter-all",
      "All",
    ),
    runtimeLogsCopySuccessBundle: localize(
      "task-dashboard-runtime-logs-copy-success-bundle",
      "Diagnostic bundle copied to clipboard!",
    ),
    runtimeLogsCopySuccessIssue: localize(
      "task-dashboard-runtime-logs-copy-success-issue",
      "Issue summary copied to clipboard!",
    ),
    runtimeLogsCopySuccess: localize(
      "task-dashboard-runtime-logs-copy-success",
      "Copied { $count } log entries to clipboard!",
    ),
    productsEmpty: migrationFailed
      ? localize(
          "task-dashboard-products-migration-incomplete",
          "Product storage migration is incomplete. Restart Zotero to retry.",
        )
      : localize(
          "task-dashboard-products-empty",
          "No workflow products have been registered yet.",
        ),
    productsNoFiles: localize(
      "task-dashboard-products-no-files",
      "No product files.",
    ),
    productsRawMarkdown: localize(
      "task-dashboard-products-raw-markdown",
      "Raw Markdown",
    ),
    productsSelectFile: localize(
      "task-dashboard-products-select-file",
      "Select a file to preview.",
    ),
    productsOpenWorkspace: localize(
      "task-dashboard-products-open-workspace",
      "Export Product",
    ),
    productsOpenRun: localize("task-dashboard-products-open-run", "Open Run"),
    productsRemove: localize(
      "task-dashboard-products-remove",
      "Remove From Products",
    ),
    productsPreviewUnavailable: localize(
      "task-dashboard-products-preview-unavailable",
      "Select a file to preview.",
    ),
    productsListTitle: localize(
      "task-dashboard-products-list-title",
      "Products",
    ),
    productsListCollapse: localize(
      "task-dashboard-products-list-collapse",
      "Collapse product list",
    ),
    productsListExpand: localize(
      "task-dashboard-products-list-expand",
      "Expand product list",
    ),
    productsListRail: localize("task-dashboard-products-list-rail", "Products"),
    productsSectionFiles: localize(
      "task-dashboard-products-section-files",
      "Products",
    ),
    productsSectionFeedback: localize(
      "task-dashboard-products-section-feedback",
      "Skill Feedback",
    ),
    productsViewerWrap: localize("task-dashboard-products-viewer-wrap", "Wrap"),
    productsViewerCopy: localize("task-dashboard-products-viewer-copy", "Copy"),
    productsViewerCopied: localize(
      "task-dashboard-products-viewer-copied",
      "Copied",
    ),
    productsViewerCopyFailed: localize(
      "task-dashboard-products-viewer-copy-failed",
      "Copy failed",
    ),
    feedbackEmpty: localize(
      "task-dashboard-feedback-empty",
      "No skill feedback has been collected yet.",
    ),
    feedbackFilterSkill: localize(
      "task-dashboard-feedback-filter-skill",
      "Skill",
    ),
    feedbackFilterAllSkills: localize(
      "task-dashboard-feedback-filter-all-skills",
      "All skills",
    ),
    feedbackSelectAll: localize(
      "task-dashboard-feedback-select-all",
      "Select all",
    ),
    feedbackExportSelected: localize(
      "task-dashboard-feedback-export-selected",
      "Export Selected",
    ),
    feedbackDeleteSelected: localize(
      "task-dashboard-feedback-delete-selected",
      "Delete Selected",
    ),
    feedbackDeleteAll: localize(
      "task-dashboard-feedback-delete-all",
      "Delete All",
    ),
    feedbackExportEmpty: localize(
      "task-dashboard-feedback-export-empty",
      "Select at least one feedback record to export.",
    ),
    feedbackExportSuccess: localize(
      "task-dashboard-feedback-export-success",
      "Skill feedback export file created.",
    ),
    runtimeLogsContextScope: localize(
      "task-dashboard-runtime-logs-context-scope",
      "Active Context Filters: ",
    ),
    homeWorkflowTitle: localize(
      "task-dashboard-home-workflows-title",
      "Workflows",
    ),
    homeWorkflowDocButton: localize(
      "task-dashboard-home-workflow-doc",
      "Description",
    ),
    homeWorkflowRunButton: localize(
      "task-dashboard-home-workflow-run",
      "Run workflow",
    ),
    homeWorkflowSettingsButton: localize(
      "task-dashboard-home-workflow-settings",
      "Settings",
    ),
    homeWorkflowBuiltinBadge: localize(
      "task-dashboard-home-workflow-builtin",
      "Official",
    ),
    homeWorkflowCoreBadge: localize(
      "task-dashboard-home-workflow-core",
      "Core",
    ),
    homeWorkflowDocMissingReadme: localize(
      "task-dashboard-home-workflow-doc-missing-readme",
      "README.md was not found for this workflow.",
    ),
    homeWorkflowDocBack: localize(
      "task-dashboard-home-workflow-doc-back",
      "Back to Dashboard",
    ),
    homeSummaryTitle: localize(
      "task-dashboard-home-summary-title",
      "Task Summary",
    ),
    backendUnavailable: localize(
      "task-dashboard-skillrunner-backend-unavailable",
      "Backend {backend} is temporarily unreachable. Please try again later.",
    ),
    backendUnavailableTag: localize(
      "task-dashboard-backend-unavailable-tag",
      "Unavailable",
    ),
    sidebarCollapse: localize(
      "task-dashboard-sidebar-collapse",
      "Collapse sidebar",
    ),
    sidebarExpand: localize("task-dashboard-sidebar-expand", "Expand sidebar"),
    sidebarSearchBackends: localize(
      "task-dashboard-sidebar-search-backends",
      "Filter backends...",
    ),
    sidebarDebugGroup: localize(
      "task-dashboard-sidebar-debug-group",
      "Debug Diagnostics",
    ),
    sidebarBackendGroupAcp: localize(
      "task-dashboard-sidebar-backend-group-acp",
      "ACP",
    ),
    sidebarBackendGroupSkillrunner: localize(
      "task-dashboard-sidebar-backend-group-skillrunner",
      "SkillRunner",
    ),
    sidebarBackendGroupGeneric: localize(
      "task-dashboard-sidebar-backend-group-generic",
      "Generic HTTP",
    ),
    sidebarNoMatchingBackends: localize(
      "task-dashboard-sidebar-no-matching-backends",
      "No matching backends.",
    ),
    homeFilterTasks: localize(
      "task-dashboard-home-filter-tasks",
      "Search active tasks...",
    ),
    homeFilterReset: localize(
      "task-dashboard-home-filter-reset",
      "Reset filters",
    ),
    homeFilterEmpty: localize(
      "task-dashboard-home-filter-empty",
      "No tasks match the current filter.",
    ),
    workflowSearchPlaceholder: localize(
      "task-dashboard-workflow-search-placeholder",
      "Search workflows...",
    ),
    workflowSearchEmpty: localize(
      "task-dashboard-workflow-search-empty",
      "No matching workflows.",
    ),
    skillRunnerConnectionAuditFilterBackend: localize(
      "task-dashboard-skillrunner-audit-filter-backend",
      "All backends",
    ),
    skillRunnerConnectionAuditFilterEvent: localize(
      "task-dashboard-skillrunner-audit-filter-event",
      "All events",
    ),
    skillRunnerConnectionAuditFilterSearch: localize(
      "task-dashboard-skillrunner-audit-filter-search",
      "Filter by request, operation, reason...",
    ),
    skillRunnerConnectionAuditFilterReset: localize(
      "task-dashboard-skillrunner-audit-filter-reset",
      "Reset",
    ),
    skillRunnerConnectionAuditFilterEmpty: localize(
      "task-dashboard-skillrunner-audit-filter-empty",
      "No matching events.",
    ),
    skillRunnerConnectionAuditDetailTitle: localize(
      "task-dashboard-skillrunner-audit-detail-title",
      "Event Metadata",
    ),
    skillRunnerConnectionAuditDetailCopy: localize(
      "task-dashboard-skillrunner-audit-detail-copy",
      "Copy Event JSON",
    ),
    synthesisSidecarFacts: localize(
      "task-dashboard-synthesis-sidecar-facts",
      "Facts",
    ),
    acpTraceCopy: localize("task-dashboard-acp-trace-copy", "Copy"),
    acpTraceCopied: localize("task-dashboard-acp-trace-copied", "Copied"),
    acpTraceBindingLabel: localize(
      "task-dashboard-acp-trace-binding-label",
      "Binding",
    ),
    acpTraceSavedPathLabel: localize(
      "task-dashboard-acp-trace-saved-path-label",
      "Trace path",
    ),
    acpTraceTelemetryState: localize(
      "task-dashboard-acp-trace-telemetry-state",
      "State",
    ),
    acpTraceTelemetryEvents: localize(
      "task-dashboard-acp-trace-telemetry-events",
      "Events",
    ),
    acpTraceTelemetryBytes: localize(
      "task-dashboard-acp-trace-telemetry-bytes",
      "Bytes",
    ),
    acpTraceTelemetryTurns: localize(
      "task-dashboard-acp-trace-telemetry-turns",
      "Active turns",
    ),
    acpTraceTelemetryRequests: localize(
      "task-dashboard-acp-trace-telemetry-requests",
      "Active requests",
    ),
    acpTraceTelemetryCompletion: localize(
      "task-dashboard-acp-trace-telemetry-completion",
      "Completion",
    ),
    homeWorkflowCollapse: localize(
      "task-dashboard-home-workflows-collapse",
      "Collapse",
    ),
    homeWorkflowExpand: localize(
      "task-dashboard-home-workflows-expand",
      "Expand",
    ),
    homeFilterAllStatus: localize(
      "task-dashboard-home-filter-all-status",
      "All",
    ),
    homeFilterWaiting: localize(
      "task-dashboard-home-filter-waiting",
      "Waiting",
    ),
    homeFilterAllBackends: localize(
      "task-dashboard-home-filter-all-backends",
      "All backends",
    ),
    runtimeLogsActionsMenu: localize(
      "task-dashboard-runtime-logs-actions-menu",
      "Export & Actions",
    ),
    runtimeLogsSearchPlaceholder: localize(
      "task-dashboard-runtime-logs-search",
      "Search messages / Request ID...",
    ),
    backendSearchRunsPlaceholder: localize(
      "task-dashboard-backend-search-runs",
      "Filter runs / Request ID...",
    ),
    backendRunDetailsTitle: localize(
      "task-dashboard-backend-run-details",
      "Run Details",
    ),
    backendCopyRequestId: localize(
      "task-dashboard-backend-copy-request-id",
      "Copy Request ID",
    ),
    backendTabRuns: localize("task-dashboard-backend-runs-tab", "Runs"),
    backendTabManagement: localize(
      "task-dashboard-backend-management-tab",
      "Management",
    ),
    migrationsColStatus: localize(
      "task-dashboard-migrations-col-status",
      "Status / Issue",
    ),
    migrationsColCitations: localize(
      "task-dashboard-migrations-col-citations",
      "Citations (V/U/R/D)",
    ),
    migrationsColPolicy: localize(
      "task-dashboard-migrations-col-policy",
      "Policy",
    ),
    piOpsTab: localize("task-dashboard-pi-ops-tab", "Built-in Agent"),
    piOpsRuns: localize("task-dashboard-pi-ops-runs", "Runs"),
    piOpsFailures: localize("task-dashboard-pi-ops-failures", "Failures"),
    piOpsAudit: localize("task-dashboard-pi-ops-audit", "Audit"),
    piOpsRunning: localize("task-dashboard-pi-ops-running", "Running"),
    piOpsWaiting: localize("task-dashboard-pi-ops-waiting", "Waiting"),
    piOpsToday: localize("task-dashboard-pi-ops-today", "Failures today"),
    piOpsTokens: localize("task-dashboard-pi-ops-tokens", "Tokens today"),
    piOpsSettings: localize("task-dashboard-pi-ops-settings", "Agent settings"),
    piOpsRefresh: localize("task-dashboard-pi-ops-refresh", "Refresh"),
    piOpsDiagnostic: localize(
      "task-dashboard-pi-ops-diagnostic",
      "Diagnostic mode",
    ),
    piOpsSearch: localize(
      "task-dashboard-pi-ops-search",
      "Search name, model, stage, or error code",
    ),
    piOpsAll: localize("task-dashboard-pi-ops-all", "All"),
    piOpsKind: localize("task-dashboard-pi-ops-kind", "Kind"),
    piOpsStatus: localize("task-dashboard-pi-ops-status", "Status"),
    piOpsTime: localize("task-dashboard-pi-ops-time", "Time"),
    piOpsDay: localize("task-dashboard-pi-ops-day", "Today"),
    piOpsWeek: localize("task-dashboard-pi-ops-week", "Last 7 days"),
    piOpsConversation: localize(
      "task-dashboard-pi-ops-conversation",
      "Conversation",
    ),
    piOpsSkill: localize("task-dashboard-pi-ops-skill", "Skill run"),
    piOpsName: localize("task-dashboard-pi-ops-name", "Name"),
    piOpsActivity: localize(
      "task-dashboard-pi-ops-activity",
      "Recent activity",
    ),
    piOpsModel: localize("task-dashboard-pi-ops-model", "Model"),
    piOpsUpdated: localize("task-dashboard-pi-ops-updated", "Updated"),
    piOpsOpen: localize("task-dashboard-pi-ops-open", "Open workspace"),
    piOpsCancel: localize("task-dashboard-pi-ops-cancel", "Cancel run"),
    piOpsPause: localize("task-dashboard-pi-ops-pause", "Interrupt task"),
    piOpsBack: localize("task-dashboard-pi-ops-back", "Back"),
    piOpsCopy: localize(
      "task-dashboard-pi-ops-copy",
      "Copy diagnostic summary",
    ),
    piOpsExport: localize(
      "task-dashboard-pi-ops-export",
      "Export diagnostic bundle",
    ),
    piOpsEmpty: localize("task-dashboard-pi-ops-empty", "No records"),
    piOpsIncomplete: localize(
      "task-dashboard-pi-ops-incomplete",
      "Some records are not yet available",
    ),
    piOpsPrevious: localize("task-dashboard-pi-ops-previous", "Previous"),
    piOpsNext: localize("task-dashboard-pi-ops-next", "Next"),
    piOpsClear: localize("task-dashboard-pi-ops-clear", "Clear filters"),
    piOpsCode: localize("task-dashboard-pi-ops-code", "Error code"),
    piOpsReason: localize("task-dashboard-pi-ops-reason", "Reason"),
    piOpsStage: localize("task-dashboard-pi-ops-stage", "Stage"),
    piOpsException: localize(
      "task-dashboard-pi-ops-exception",
      "Exception type",
    ),
    piOpsProviderName: localize(
      "task-dashboard-pi-ops-provider-name",
      "Provider",
    ),
    piOpsDuration: localize("task-dashboard-pi-ops-duration", "Duration"),
    piOpsWrite: localize("task-dashboard-pi-ops-write", "Workflow writeback"),
    piOpsPaused: localize("task-dashboard-pi-ops-paused", "Paused"),
    piOpsCompleted: localize("task-dashboard-pi-ops-completed", "Completed"),
    piOpsFailed: localize("task-dashboard-pi-ops-failed", "Failed"),
    piOpsCancelled: localize("task-dashboard-pi-ops-cancelled", "Cancelled"),
    piOpsCancelling: localize("task-dashboard-pi-ops-cancelling", "Cancelling"),
    piOpsUncertain: localize(
      "task-dashboard-pi-ops-uncertain",
      "Status unknown",
    ),
    piOpsMissingClock: localize(
      "task-dashboard-pi-ops-missing-clock",
      "The runtime is missing performance.now(), so the model response stream cannot be created",
    ),
    piOpsUpdate: localize(
      "task-dashboard-pi-ops-update",
      "Update the plugin and restart Zotero",
    ),
    piOpsCredentials: localize(
      "task-dashboard-pi-ops-credentials",
      "Credentials are missing or expired",
    ),
    piOpsCheckSettings: localize(
      "task-dashboard-pi-ops-check-settings",
      "Check model and credential settings",
    ),
    piOpsNetwork: localize(
      "task-dashboard-pi-ops-network",
      "Unable to connect to the model service",
    ),
    piOpsCheckNetwork: localize(
      "task-dashboard-pi-ops-check-network",
      "Check the network and service address",
    ),
    piOpsTimeout: localize(
      "task-dashboard-pi-ops-timeout",
      "Model request timed out",
    ),
    piOpsRateLimit: localize(
      "task-dashboard-pi-ops-rate-limit",
      "Request was rate limited",
    ),
    piOpsRetryLater: localize(
      "task-dashboard-pi-ops-retry-later",
      "Try again later",
    ),
    piOpsProvider: localize(
      "task-dashboard-pi-ops-provider",
      "Model service returned an error",
    ),
    piOpsNotSubmitted: localize(
      "task-dashboard-pi-ops-not-submitted",
      "The agent ended without submitting a Skill result",
    ),
    piOpsUnknown: localize(
      "task-dashboard-pi-ops-unknown",
      "Existing records are insufficient to determine the cause",
    ),
    piOpsInspect: localize(
      "task-dashboard-pi-ops-inspect",
      "Inspect audit events or export a diagnostic bundle",
    ),
    piOpsWriteback: localize(
      "task-dashboard-pi-ops-writeback",
      "Workflow writeback failed",
    ),
    piOpsCheckWriteback: localize(
      "task-dashboard-pi-ops-check-writeback",
      "Check the writeback receipt, confirm the impact, then retry",
    ),
    piOpsError: localize(
      "task-dashboard-pi-ops-error",
      "Operation failed. Refresh and try again.",
    ),
    piOpsStale: localize(
      "task-dashboard-pi-ops-stale",
      "Records have been updated. Refresh",
    ),
    piOpsCopied: localize(
      "task-dashboard-pi-ops-copied",
      "Diagnostic summary copied",
    ),
    piOpsExported: localize(
      "task-dashboard-pi-ops-exported",
      "Diagnostic bundle exported",
    ),
    piOpsPreparing: localize(
      "task-dashboard-pi-ops-preparing",
      "Preparing request",
    ),
    piOpsCalling: localize("task-dashboard-pi-ops-calling", "Calling model"),
    piOpsTool: localize("task-dashboard-pi-ops-tool", "Running tool"),
    piOpsStopped: localize("task-dashboard-pi-ops-stopped", "Stop requested"),
    piOpsConfirm: localize(
      "task-dashboard-pi-ops-confirm",
      "Stop the current task?",
    ),
    piOpsClaimed: localize("task-dashboard-pi-ops-claimed", "Writing back"),
    piOpsSkipped: localize("task-dashboard-pi-ops-skipped", "Skipped"),
    piOpsTimeline: localize(
      "task-dashboard-pi-ops-timeline",
      "Execution timeline",
    ),
    piOpsDetails: localize("task-dashboard-pi-ops-details", "Details"),
  };
}
