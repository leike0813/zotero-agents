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
import type { PiGatewayToolDefinition } from "./piToolGateway";
import type { ZoteroHostAcquisition } from "./zoteroHost/zoteroHostAcquisition";
import {
  AcquisitionError,
  hasAcquisitionGrant,
  requireAcquisitionGrant,
  type AcquisitionScope,
} from "./zoteroHost/zoteroHostAcquisitionAuthority";
import type { AcquisitionInputs } from "./zoteroHost/zoteroHostAcquisitionTypes";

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
        try {
          requireAcquisitionGrant(scope);
          const result =
            name === "profiles"
              ? await api.profiles(scope)
              : await api[name](input as never, scope);
          requireAcquisitionGrant(scope);
          return {
            status: "completed",
            value: result as JsonValue,
            effectCertainty: read ? "not_applicable" : "confirmed_complete",
          };
        } catch (error) {
          return {
            status: "failed",
            code:
              error instanceof AcquisitionError ? error.code : "unavailable",
            effectCertainty: read ? "not_applicable" : "unknown",
          };
        }
      },
    };
  });
}
