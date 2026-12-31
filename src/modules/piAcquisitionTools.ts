import { ACQUISITION_SCHEMAS } from "../schemas/zoteroHostAcquisitionSchemas";
import type {
  JsonObject,
  JsonValue,
  PortableItemRef,
} from "../workflows/types";
import { createRuntimeBoundZoteroHostPreparedFiles } from "./zoteroHost/zoteroHostPreparedFiles";
import {
  acquireHostBridgeUploadedFileLease,
  getHostBridgeFileDescriptor,
  releaseHostBridgeUploadedFileLease,
} from "./runtimeFileRegistry";
import type {
  PiGatewayCallResult,
  PiGatewayToolDefinition,
} from "./piToolGateway";
import type { ZoteroHostAcquisition } from "./zoteroHost/zoteroHostAcquisition";
import {
  AcquisitionError,
  hasAcquisitionGrant,
  requireAcquisitionGrant,
  type AcquisitionScope,
} from "./zoteroHost/zoteroHostAcquisitionAuthority";
import {
  ACQUISITION_REASONS,
  type AcquisitionInputs,
} from "./zoteroHost/zoteroHostAcquisitionTypes";

export function acquisitionProgress(
  results: readonly PiGatewayCallResult[],
): string | undefined {
  // Only the ready positions matter, never changing call IDs or page content.
  const ready = results.flatMap(({ name, status, value }, index) =>
    (name === "zotero_acquisition_observe" ||
      name === "zotero_acquisition_get_download") &&
    status === "completed" &&
    value &&
    typeof value === "object" &&
    "state" in value &&
    value.state === "ready"
      ? [index]
      : [],
  );
  return ready.length ? ready.join(",") : undefined;
}

// Acquisition reasons come from the shared acquisition contract; the remaining
// codes are defined by the authority/owner and have no untrusted payload.
const TRUSTED_REASONS = new Set<string>([
  ...ACQUISITION_REASONS,
  "task_grant_invalid",
  "parent_not_confirmed",
  "invalid_url",
  "profile_not_found",
  "page_owner_mismatch",
  "page_unavailable",
  "session_owner_mismatch",
  "download_owner_mismatch",
  "stale_cursor",
  "stale_target",
  "idempotency_conflict",
  "profile_busy",
  "parent_changed",
  "resource_limit",
  "runtime_unavailable",
  "authentication_suppressed",
  "profile_signed_out",
  "acquisition_file_required",
  "secure_random_unavailable",
  "task_owner_missing",
  "page_close_timeout",
  "profile_clear_failed",
  "page_observation_timeout",
]);

function trustedReason(reason: string): string | undefined {
  return TRUSTED_REASONS.has(reason) ? reason : undefined;
}

function acquisitionFailureSuggestion(reason: string, code: string): string {
  if (reason === "invalid_url")
    return "Provide an absolute HTTP or HTTPS URL without credentials.";
  if (reason === "task_grant_invalid" || code === "permission_denied")
    return "Start a new authorized acquisition task and use its current references.";
  if (code === "invalid_request")
    return "Check the required fields and reference values against the tool schema.";
  if (reason === "resource_limit")
    return "Release unused pages or downloads before trying again.";
  if (reason === "stale_target" || reason === "stale_cursor")
    return "Observe the page again and use the returned revision or cursor.";
  if (reason === "authentication_suppressed" || reason === "profile_signed_out")
    return "Open a new acquisition task and authenticate in the local window again.";
  if (reason === "authentication_required")
    return "Complete authentication in the local browser window, then observe again.";
  if (reason === "authentication_timeout" || reason === "window_closed")
    return "Start a new acquisition attempt and authenticate in the local window.";
  return "Check the current task state and confirm the prior result before any retry.";
}

export async function preparePiAcquiredAttachment(
  scope: AcquisitionScope,
  args: JsonObject,
) {
  const owner = requireAcquisitionGrant(scope);
  const placement = args.placement as {
    kind: string;
    parentRef?: PortableItemRef;
  };
  if (
    placement?.kind !== "child" ||
    !placement.parentRef ||
    getHostBridgeFileDescriptor(args.fileId).sourceKind !==
      "authorized-acquisition"
  )
    throw new AcquisitionError(
      "permission_denied",
      "acquisition_file_required",
    );
  const files = createRuntimeBoundZoteroHostPreparedFiles();
  const lease = await acquireHostBridgeUploadedFileLease(
    [String(args.fileId)],
    owner,
    placement.parentRef,
  );
  let consumed = false;
  const dispose = async () => {
    try {
      await files.dispose();
    } finally {
      await releaseHostBridgeUploadedFileLease(lease.leaseId, consumed);
    }
  };
  try {
    const { source, descriptor } = lease.resolved[0];
    requireAcquisitionGrant(scope);
    const prepared = await files.prepareStoredAttachment({
      path: source.path,
      targetFilename:
        typeof args.targetFilename === "string"
          ? args.targetFilename
          : undefined,
      defaultMetadata: {
        title: descriptor.displayName,
        contentType: descriptor.contentType,
      },
    });
    requireAcquisitionGrant(scope);
    return {
      prepared,
      manifest: prepared.snapshot,
      preparedFiles: files,
      dispose,
      consume: () => {
        consumed = true;
      },
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export function createPiAcquisitionTools(
  api: ZoteroHostAcquisition,
  scope: AcquisitionScope | undefined,
): PiGatewayToolDefinition[] {
  if (scope?.kind !== "pi-skill-run" || !hasAcquisitionGrant(scope)) return [];
  const names = Object.keys(ACQUISITION_SCHEMAS) as (keyof AcquisitionInputs)[];
  return names.map((name) => {
    const { summary, inputSchema, effect } = ACQUISITION_SCHEMAS[name];
    const read = effect === "read";
    return {
      capabilityId: "acquisition." + name,
      name: "zotero_acquisition_" + name,
      description: summary,
      schema: inputSchema,
      minimumEffects: ["task-acquisition"],
      maxResultBytes: 50 * 1024,
      classify: () => ({
        effects: ["task-acquisition"],
        authorizationKeys: [],
        resourceKeys: read ? [] : ["acquisition:" + scope.ownerId],
        cost: 1,
      }),
      execute: async (input, context) => {
        if (context.signal.aborted)
          return { status: "canceled", effectCertainty: "confirmed_none" };
        // First check is the admission boundary. Failures after the API call
        // may follow an effect and must retain unknown certainty.
        let admitted = false;
        try {
          requireAcquisitionGrant(scope);
          admitted = true;
          const result =
            name === "profiles"
              ? await api.profiles(scope)
              : await api[name](input as never, scope);
          requireAcquisitionGrant(scope);
          return {
            status: "completed",
            value: result as JsonValue,
            effectCertainty: "confirmed_complete",
          };
        } catch (error) {
          const typed = error instanceof AcquisitionError ? error : undefined;
          const reason = typed ? trustedReason(typed.reason) : undefined;
          const code =
            error instanceof AcquisitionError ? error.code : "unavailable";
          const rejectedBeforeEffect =
            !admitted &&
            typed !== undefined &&
            (typed.code === "permission_denied" ||
              typed.code === "invalid_request");
          const effectCertainty = rejectedBeforeEffect
            ? "confirmed_none"
            : read
              ? admitted
                ? "not_applicable"
                : "confirmed_none"
              : "unknown";
          return {
            status: "failed",
            code,
            effectCertainty,
            details: {
              ...(reason ? { reason } : {}),
              suggestion:
                effectCertainty === "unknown"
                  ? "Check the current task state and prior result; the prior attempt may have already started."
                  : acquisitionFailureSuggestion(reason || "", code),
            },
          };
        }
      },
    };
  });
}
